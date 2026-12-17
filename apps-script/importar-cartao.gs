/**
 * Importa compras do cartão (Meu Pluggy / Open Finance) para a aba "pendentes".
 * Cole em: planilha > Extensões > Apps Script.
 *
 * Configurações do projeto > Propriedades do script:
 *   PLUGGY_CLIENT_ID      Client ID do dashboard.pluggy.ai
 *   PLUGGY_CLIENT_SECRET  Client Secret (vence: confira a data no dashboard)
 *   PLUGGY_ITEM_IDS       IDs das conexões, separados por vírgula
 *   CARTOES               (opcional) final=forma de pagamento, ex.: 1234=Itaú,5678=Inter
 *   DESDE                 (opcional) AAAA-MM-DD; se vazio, 30 dias antes da 1ª importação
 *
 * Nenhuma chave fica neste arquivo.
 */

var API = 'https://api.pluggy.ai'
var ABA = 'pendentes'
var COLUNAS = ['id', 'data', 'descricao', 'valor', 'forma_pagamento', 'cartao', 'parcela', 'total_parcelas', 'data_compra', 'situacao', 'categoria_banco']
var COL_CATEGORIA = COLUNAS.indexOf('categoria_banco') + 1
var FUSO = 'America/Sao_Paulo'
var JANELA_DIAS = 60
var HORARIOS = [8, 13]
/** Lançadas e ignoradas mais antigas que isso saem da aba. Precisa ser maior que JANELA_DIAS, senão voltam. */
var GUARDAR_DIAS = 90

/** Rode primeiro: só mostra no registro o que chega do banco, sem gravar nada. */
function testar() {
  var chave = autenticar_()
  contasCartao_(chave).forEach(function (conta) {
    var compras = transacoes_(chave, conta.id, diasAtras_(30))
    Logger.log('CARTÃO %s (final %s): %s lançamentos nos últimos 30 dias', conta.name, final_(conta.number), compras.length)
    var hoje = diasAtras_(0)
    compras
      .filter(function (t) { return dia_(t.date) <= hoje }) // sem as parcelas futuras
      .sort(function (a, b) { return b.date.localeCompare(a.date) })
      .slice(0, 8)
      .forEach(function (t) {
        Logger.log('  %s | %s | %s | categoria: %s', dia_(t.date), t.amount, t.description, t.category || '(vazia)')
      })
  })
}

/** Grava em "pendentes" o que ainda não foi importado. */
function sincronizar() {
  var trava = LockService.getScriptLock()
  trava.waitLock(30000)
  try {
    var props = PropertiesService.getScriptProperties()
    var desde = props.getProperty('DESDE')
    if (!desde) {
      desde = diasAtras_(30)
      props.setProperty('DESDE', desde)
    }
    var janela = diasAtras_(JANELA_DIAS)
    var inicio = desde > janela ? desde : janela
    var hoje = diasAtras_(0)

    var cartoes = {}
    String(props.getProperty('CARTOES') || '').split(',').forEach(function (par) {
      var p = par.split('=')
      if (p.length === 2) cartoes[p[0].trim()] = p[1].trim()
    })

    var aba = abaPendentes_()
    limpar_(aba)
    /** id → linha na aba */
    var vistos = {}
    var categorias = []
    if (aba.getLastRow() > 1) {
      aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues().forEach(function (l, i) { vistos[String(l[0])] = i + 2 })
      categorias = aba.getRange(2, COL_CATEGORIA, aba.getLastRow() - 1, 1).getValues()
    }
    var preenchidas = 0

    var chave = autenticar_()
    var novas = []
    contasCartao_(chave).forEach(function (conta) {
      var fim = final_(conta.number)
      transacoes_(chave, conta.id, inicio).forEach(function (t) {
        var data = dia_(t.date)
        // parcelas futuras chegam como PENDING com data à frente
        if (vistos[t.id]) {
          // já importada sem categoria: só completa essa coluna
          var i = vistos[t.id] - 2
          if (categorias[i] && !categorias[i][0] && t.category) {
            categorias[i][0] = texto_(t.category)
            preenchidas++
          }
          return
        }
        if (data > hoje || data < inicio) return
        // pagamento da fatura não é compra (estornos, também negativos, entram)
        if (t.amount < 0 && /pagamento/i.test(t.description)) return
        var meta = t.creditCardMetadata || {}
        vistos[t.id] = true
        novas.push([
          t.id,
          data,
          texto_(t.description),
          t.amountInAccountCurrency != null ? t.amountInAccountCurrency : t.amount,
          cartoes[fim] || '',
          texto_(conta.name + ' ' + fim),
          meta.installmentNumber || '',
          meta.totalInstallments || '',
          meta.purchaseDate ? dia_(meta.purchaseDate) : '',
          'pendente',
          texto_(t.category),
        ])
      })
    })

    if (preenchidas) aba.getRange(2, COL_CATEGORIA, categorias.length, 1).setValues(categorias)
    if (novas.length) {
      novas.sort(function (a, b) { return a[1].localeCompare(b[1]) })
      var faixa = aba.getRange(aba.getLastRow() + 1, 1, novas.length, COLUNAS.length)
      faixa.setNumberFormat('@')
      aba.getRange(faixa.getRow(), 4, novas.length, 1).setNumberFormat('0.00')
      faixa.setValues(novas)
    }
    Logger.log('%s compra(s) nova(s), %s categoria(s) completada(s).', novas.length, preenchidas)
  } finally {
    trava.releaseLock()
  }
}

/** Rode uma vez para importar sozinho duas vezes por dia (perto das 8h e das 13h). */
function agendar() {
  ScriptApp.getProjectTriggers().forEach(function (g) {
    if (g.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(g)
  })
  HORARIOS.forEach(function (hora) {
    ScriptApp.newTrigger('sincronizar').timeBased().everyDays(1).atHour(hora).inTimezone(FUSO).create()
  })
}

// ---------- Pluggy ----------

function autenticar_() {
  var props = PropertiesService.getScriptProperties()
  var resposta = chamar_('/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: props.getProperty('PLUGGY_CLIENT_ID'),
      clientSecret: props.getProperty('PLUGGY_CLIENT_SECRET'),
    }),
  })
  return resposta.apiKey
}

function contasCartao_(chave) {
  var ids = String(PropertiesService.getScriptProperties().getProperty('PLUGGY_ITEM_IDS') || '')
    .split(',')
    .map(function (s) { return s.trim() })
    .filter(String)
  if (!ids.length) throw new Error('Preencha PLUGGY_ITEM_IDS nas propriedades do script.')
  var contas = []
  ids.forEach(function (id) {
    var r = chamar_('/accounts?type=CREDIT&itemId=' + encodeURIComponent(id), { headers: { 'X-API-KEY': chave } })
    contas = contas.concat(r.results)
  })
  if (!contas.length) throw new Error('Nenhum cartão de crédito encontrado nessas conexões.')
  return contas
}

function transacoes_(chave, contaId, desde) {
  var caminho = '/v2/transactions?accountId=' + encodeURIComponent(contaId) + '&dateFrom=' + desde
  var todas = []
  while (caminho) {
    var r = chamar_(caminho, { headers: { 'X-API-KEY': chave } })
    todas = todas.concat(r.results)
    caminho = r.next ? '/v2/transactions' + r.next.slice(r.next.indexOf('?')) : null
  }
  return todas
}

function chamar_(caminho, opcoes) {
  opcoes.muteHttpExceptions = true
  var r = UrlFetchApp.fetch(API + caminho, opcoes)
  if (r.getResponseCode() !== 200) {
    throw new Error('Pluggy ' + r.getResponseCode() + ' em ' + caminho.split('?')[0] + ': ' + r.getContentText().slice(0, 300))
  }
  return JSON.parse(r.getContentText())
}

// ---------- planilha ----------

function abaPendentes_() {
  var planilha = SpreadsheetApp.getActiveSpreadsheet()
  var aba = planilha.getSheetByName(ABA)
  if (!aba) {
    aba = planilha.insertSheet(ABA)
    aba.getRange(1, 1, 1, COLUNAS.length).setValues([COLUNAS])
    aba.setFrozenRows(1)
  }
  // aba criada por uma versão anterior do script
  aba.getRange(1, COL_CATEGORIA).setValue('categoria_banco')
  return aba
}

/** Tira as compras já resolvidas e antigas. As que faltam revisar ficam. */
function limpar_(aba) {
  if (aba.getLastRow() < 2) return
  var faixa = aba.getRange(2, 1, aba.getLastRow() - 1, COLUNAS.length)
  var linhas = faixa.getValues()
  var limite = diasAtras_(GUARDAR_DIAS)
  var iData = COLUNAS.indexOf('data')
  var iSituacao = COLUNAS.indexOf('situacao')
  var ficam = linhas.filter(function (l) {
    var resolvida = l[iSituacao] === 'lancado' || l[iSituacao] === 'ignorado'
    var data = l[iData] instanceof Date ? dia_(l[iData]) : String(l[iData])
    return !resolvida || data >= limite
  })
  if (ficam.length === linhas.length) return
  faixa.clearContent()
  if (ficam.length) aba.getRange(2, 1, ficam.length, COLUNAS.length).setValues(ficam)
  Logger.log('%s compra(s) antiga(s) apagada(s).', linhas.length - ficam.length)
}

/** Descrição vinda do banco nunca pode virar fórmula. */
function texto_(s) {
  var t = String(s || '').trim()
  return /^[=+\-@]/.test(t) ? "'" + t : t
}

function final_(numero) {
  return String(numero || '').slice(-4)
}

function dia_(iso) {
  return Utilities.formatDate(new Date(iso), FUSO, 'yyyy-MM-dd')
}

function diasAtras_(n) {
  return Utilities.formatDate(new Date(Date.now() - n * 864e5), FUSO, 'yyyy-MM-dd')
}
