import { faturaDaCompra, formaDe, itensDoMes } from './finance'
import { str } from './model'
import type { Lancamento, Model, Pendente } from './model'

/** "AMAZON MARKETPLACE07/10" → descrição sem o sufixo e a parcela 7 de 10. */
export function lerParcela(p: Pendente): { descricao: string; parcela: number; total: number } {
  const m = p.descricao.match(/^(.*?)\s*(\d{2})\/(\d{2})$/)
  const parcela = p.parcela || (m ? Number(m[2]) : 0)
  const total = p.total_parcelas || (m ? Number(m[3]) : 0)
  const parcelada = total > 1 && parcela >= 1 && parcela <= total
  // sem parcelamento, o "NN/NN" do fim pode ser outra coisa (uma data): fica na descrição
  return {
    descricao: parcelada && m ? m[1].trim() : p.descricao,
    parcela: parcelada ? parcela : 0,
    total: parcelada ? total : 0,
  }
}

/** Mês de referência sugerido: o da fatura em que a data cai; sem cartão configurado, o mês da data. */
export function mesSugerido(model: Model, forma: string, data: string) {
  return faturaDaCompra(formaDe(model, forma), data)?.mes_ref ?? data.slice(0, 7)
}

/**
 * Lançamento do mês que parece ser esta mesma compra (mesmo valor no mesmo cartão).
 * Vale para o que foi digitado à mão, fixos e parcelas já cadastradas.
 */
export function jaLancado(model: Model, p: Pendente, forma: string, mes: string): Lancamento | undefined {
  const parcelada = lerParcela(p).total > 0
  const dia = (d: string) => Date.parse(d) / 864e5
  const compra = p.data_compra || p.data
  return itensDoMes(model, mes).itens.find((l) => {
    if (forma && l.forma_pagamento && l.forma_pagamento.toLowerCase() !== forma.toLowerCase()) return false
    // parcelas podem diferir por centavos na divisão
    if (Math.abs(l.valor - p.valor) > (parcelada && l.tipo === 'parcela' ? 0.1 : 0.005)) return false
    if (l.tipo !== 'gasto') return true
    return !l.data || Math.abs(dia(l.data) - dia(compra)) <= 3
  })
}

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Cartões que o banco não chama pelo nome do banco: [nome que vem do banco, sua forma de pagamento]. */
const APELIDOS: [RegExp, string][] = [[/^gold\b/i, 'Inter']]

/** A sua forma de pagamento reconhecida pelo nome do cartão que vem do banco ("Itau Uniclass…" → Itaú). */
export function formaPeloCartao(model: Model, cartao: string) {
  const apelido = APELIDOS.find(([re]) => re.test(cartao))?.[1]
  const palavras = semAcento(apelido ?? cartao).split(/\W+/)
  return model.formas.find((f) => f.cartao && palavras.includes(semAcento(f.nome)))?.nome
}

/** chave na aba ajustes: qual categoria sua corresponde a uma categoria do banco */
export const chaveCategoriaBanco = (categoria: string) => `categoria_banco:${categoria.toLowerCase()}`

/** Categoria do banco (Pluggy, em minúsculas) → nome da sua categoria. */
const CATEGORIA_DO_BANCO: Record<string, string> = {
  'food delivery': 'Lanches',
  'eating out': 'Lanches',
  groceries: 'Mercado',
  'taxi and ride-hailing': 'Transporte',
  'gas stations': 'Combustível',
  'digital services': 'Assinaturas',
  telecommunications: 'Contas Fixas',
  pharmacy: 'Saúde',
  healthcare: 'Saúde',
  'pet supplies and vet': 'Pets',
  clothing: 'Beleza',
  'sports goods': 'Beleza',
  accomodation: 'Viagem', // a Pluggy escreve assim
  accommodation: 'Viagem',
  'airport and airlines': 'Viagem',
  tickets: 'Lazer',
  leisure: 'Lazer',
  electronics: 'Tecnologia',
  'tax on financial operations': 'Taxas',
  shopping: 'Outros',
  services: 'Outros',
}

/** Quando a descrição diz mais que a categoria do banco (que às vezes chama um 99Food de "Healthcare"). */
const PELA_DESCRICAO: [RegExp, string][] = [
  [/99 ?food|ifood|^ifd\*/i, 'Lanches'],
  [/uber ?rides|^99(sao|goian| ?app|\*)/i, 'Transporte'],
  [/bar ?(goiania|sao pa|br$)|cervej/i, 'Rolês'],
  [/pet ?love|planeta pets/i, 'Pets'],
]

const suaCategoria = (model: Model, nome: string) => model.categorias.find((c) => c.nome.toLowerCase() === nome.toLowerCase())?.nome

/** Categoria deduzida só pela descrição do banco, quando ela é inequívoca. */
export function categoriaPelaDescricao(model: Model, descricao: string) {
  const regra = PELA_DESCRICAO.find(([re]) => re.test(descricao))
  return regra && suaCategoria(model, regra[1])
}

/** A sua categoria para a categoria do banco: a que você usou da última vez; sem isso, a do mapa acima. */
export function categoriaDoBanco(model: Model, categoria: string) {
  if (!categoria) return undefined
  const aprendida = model.db.tables.ajustes.find((r) => str(r.chave) === chaveCategoriaBanco(categoria))
  return (
    (aprendida && suaCategoria(model, str(aprendida.valor))) || suaCategoria(model, CATEGORIA_DO_BANCO[categoria.toLowerCase()] ?? '')
  )
}

/** Categoria e estabelecimento usados da última vez numa compra com a mesma descrição. */
export function sugestao(model: Model, descricao: string) {
  const chave = descricao.toLowerCase()
  const anterior = [...model.lancamentos]
    .reverse()
    .find((l) => l.row && (l.descricao.toLowerCase() === chave || l.estabelecimento.toLowerCase() === chave))
  const estabelecimento = [...model.lancamentos]
    .reverse()
    .find((l) => l.estabelecimento.length > 2 && chave.includes(l.estabelecimento.toLowerCase()))?.estabelecimento
  return {
    categoria: anterior?.categoria,
    estabelecimento: anterior?.estabelecimento || estabelecimento || '',
  }
}
