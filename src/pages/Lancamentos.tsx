import { AlertTriangle, ArrowDownLeft, ChevronDown, ChevronRight, HandCoins, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cobrancasPorLancamento, ehSobraAnterior, pessoasDoLancamento, fmt, formaDe, hoje, mesAtual, mesCurto, resumoMes } from '../lib/finance'
import { corCategoria, vigente } from '../lib/model'
import type { Entrada, Lancamento, Model, Receber, TipoLimite } from '../lib/model'
import type { Finance } from '../lib/store'
import { Card, Money, cx, inputCls } from '../components/kit'
import { Dropdown } from '../components/Dropdown'
import type { OpcaoDropdown } from '../components/Dropdown'
import { EditLancamentoModal } from '../components/EditLancamentoModal'
import { EditEntradaModal } from '../components/EditEntradaModal'
import { ordemAlfabetica } from '../lib/cores'

const TIPOS = [
  { id: '', label: 'Todos' },
  { id: 'gasto', label: 'Gastos' },
  { id: 'fixo', label: 'Fixos' },
  { id: 'parcela', label: 'Parcelas' },
] as const

const diaFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Opção do filtro de estabelecimento para os lançamentos sem estabelecimento. */
const SEM_ESTAB = '__sem__'
/** Opção "De quem" que tira o que é todo de outra pessoa. */
const MEUS = '__meus__'

/** Filtro em forma de chip: mostra o nome do filtro até ser usado; ativo, mostra o valor escolhido em destaque. */
function FiltroChip({
  rotulo,
  value,
  onChange,
  opcoes,
  semBusca,
}: {
  rotulo: string
  value: string
  onChange: (v: string) => void
  opcoes: OpcaoDropdown[]
  semBusca?: boolean
}) {
  const ativo = !!value
  return (
    <Dropdown
      value={value}
      onChange={onChange}
      opcoes={opcoes}
      semBusca={semBusca}
      className="rounded-xl"
      gatilho={(atual) => (
        <span
          className={cx(
            'inline-flex h-9 max-w-48 items-center gap-1.5 rounded-xl border px-3 text-sm transition',
            ativo ? 'border-primary/30 bg-primary-soft font-medium text-primary' : 'border-line bg-card text-muted hover:border-faint/60 hover:text-ink',
          )}
        >
          {ativo && atual?.cor && <span className="size-2 shrink-0 rounded-full" style={{ background: atual.cor }} aria-hidden />}
          <span className="truncate">{ativo ? atual?.label : rotulo}</span>
          <ChevronDown size={14} className="shrink-0 opacity-70" aria-hidden />
        </span>
      )}
    />
  )
}

function rotuloDia(data: string) {
  if (!data) return 'Sem data'
  const h = hoje()
  if (data === h) return 'Hoje'
  const [y, m, d] = data.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const ontem = new Date()
  ontem.setDate(ontem.getDate() - 1)
  if (dt.toDateString() === ontem.toDateString()) return 'Ontem'
  const s = diaFmt.format(dt)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function Lancamentos({ model, mes, finance }: { model: Model; mes: string; finance: Finance }) {
  const [tipo, setTipo] = useState('')
  const [q, setQ] = useState('')
  const [forma, setForma] = useState('')
  const [categoria, setCategoria] = useState('')
  const [estabelecimento, setEstabelecimento] = useState('')
  const [dono, setDono] = useState('')
  const [editando, setEditando] = useState<Lancamento | null>(null)
  const [editandoEntrada, setEditandoEntrada] = useState<Entrada | null>(null)
  const r = resumoMes(model, mes)
  const pessoasDe = useMemo(() => pessoasDoLancamento(model), [model])

  // o que é todo de outra pessoa aparece na lista (mais apagado) só como lembrete: nunca entra nas somas
  const todos = useMemo(() => [...r.itens, ...r.itensDeOutros], [r.itens, r.itensDeOutros])
  // filtros que não são o tipo (o resumo por tipo respeita busca, forma, categoria e estabelecimento)
  const base = useMemo(() => {
    const qq = q.trim().toLowerCase()
    return todos
      .filter((l) => !forma || l.forma_pagamento === forma)
      .filter((l) => !categoria || l.categoria === categoria)
      .filter((l) => !estabelecimento || (estabelecimento === SEM_ESTAB ? !l.estabelecimento.trim() : l.estabelecimento.trim() === estabelecimento))
      .filter((l) => !dono || (dono === MEUS ? !l.de_outros : pessoasDe(l).some((x) => x.pessoa === dono)))
      .filter((l) => !qq || `${l.descricao} ${l.estabelecimento} ${l.categoria} ${l.forma_pagamento}`.toLowerCase().includes(qq))
  }, [todos, forma, categoria, estabelecimento, dono, pessoasDe, q])
  const lista = tipo ? base.filter((l) => l.tipo === tipo) : base
  // filtrando por uma pessoa, os números são o que ela ainda te deve; senão, só a sua parte
  const pessoaSel = dono && dono !== MEUS ? dono : ''
  const deve = (l: Lancamento) => pessoasDe(l).filter((x) => x.pessoa === pessoaSel && !x.recebido).reduce((a, x) => a + x.valor, 0)
  const pesa = (l: Lancamento) => (pessoaSel ? deve(l) : l.de_outros ? 0 : l.valor)
  const soma = (ls: Lancamento[]) => ls.reduce((a, l) => a + pesa(l), 0)
  const total = soma(lista)

  // tudo aqui já é a sua parte (o que outras pessoas te devolvem fica só em "A receber")
  const porTipo = TIPOS.map((t) => {
    const todosDoTipo = t.id ? base.filter((l) => l.tipo === t.id) : base
    const ls = todosDoTipo.filter((l) => pessoaSel || !l.de_outros)
    // dos outros: o que é todo deles + a parte deles nos itens divididos
    const outros = todosDoTipo.reduce((a, l) => a + (l.de_outros ? l.valor : l.valor_cheio !== undefined ? l.valor_cheio - l.valor : 0), 0)
    return { ...t, seu: soma(ls), qtd: ls.length, outros }
  })

  // regra: cada tipo do mês (todos os itens, sem filtros) até X% do salário fixo.
  const salario = model.entradasFixas.filter((f) => vigente(f, mes)).reduce((a, f) => a + f.valor, 0)
  const cobrancas = useMemo(() => cobrancasPorLancamento(model), [model])
  const totalTipo: Partial<Record<TipoLimite, number>> = {
    fixo: r.fixos,
    gasto: r.gastos,
    parcela: r.parcelas,
  }
  const alerta = (id: string) => {
    if (pessoaSel || !(id in totalTipo) || salario <= 0) return null
    const k = id as TipoLimite
    const limite = model.limites[k]
    const total = totalTipo[k] ?? 0
    const pct = total / salario
    const nivel = pct > limite ? 'bad' : pct >= limite * 0.85 ? 'warn' : 'good'
    return { k, limite, total, pct, nivel }
  }

  // agrupa por dia (mais recente primeiro); sem data vem depois e as parcelas ficam numa seção própria no fim
  const dias = useMemo(() => {
    const m = new Map<string, Lancamento[]>()
    for (const l of lista) if (l.tipo !== 'parcela') m.set(l.data || '', [...(m.get(l.data || '') ?? []), l])
    const grupos = [...m.entries()]
      .sort(([a], [b]) => (!a ? 1 : !b ? -1 : b.localeCompare(a)))
      .map(([data, ls]) => ({
        chave: data || 'sem-data',
        titulo: data ? rotuloDia(data) : 'Sem data',
        itens: ls.sort((a, b) => a.tipo.localeCompare(b.tipo) || ordemAlfabetica(a.descricao, b.descricao)),
        total: soma(ls),
      }))
    // parcelas: das que faltam mais para as que faltam menos
    const parcelas = lista
      .filter((l) => l.tipo === 'parcela')
      .sort((a, b) => (b.parcelas_restantes ?? 0) - (a.parcelas_restantes ?? 0) || ordemAlfabetica(a.descricao, b.descricao))
    if (parcelas.length) grupos.push({ chave: 'parcelas', titulo: 'Parcelas', itens: parcelas, total: soma(parcelas) })
    return grupos
  }, [lista])

  const formas = [...new Set(todos.map((l) => l.forma_pagamento).filter(Boolean))].sort(ordemAlfabetica)
  const categorias = [...new Set(todos.map((l) => l.categoria).filter(Boolean))].sort(ordemAlfabetica)
  const estabelecimentos = [...new Set(todos.map((l) => l.estabelecimento.trim()).filter(Boolean))].sort(ordemAlfabetica)
  const temSemEstab = todos.some((l) => !l.estabelecimento.trim())
  const filtrando = !!(q || forma || categoria || estabelecimento || dono)
  const pessoas = [...new Set(todos.flatMap((l) => pessoasDe(l).map((x) => x.pessoa)))].sort(ordemAlfabetica)
  const limpar = () => {
    setQ('')
    setForma('')
    setCategoria('')
    setEstabelecimento('')
    setDono('')
  }

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        {porTipo.map((t) => {
          const ativo = tipo === t.id
          const al = alerta(t.id)
          const regra = al?.nivel ?? null
          const acima = regra === 'bad'
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTipo(t.id)}
              aria-pressed={ativo}
              title={
                al
                  ? `${t.label} (sua parte): ${fmt(al.total)} = ${Math.round(al.pct * 100)}% do salário fixo (${fmt(salario)}). Limite: ${Math.round(al.limite * 100)}% = ${fmt(salario * al.limite)}`
                  : undefined
              }
              className={cx(
                'flex min-w-0 flex-col justify-start rounded-3xl border p-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:scale-[0.98] sm:p-5',
                acima ? 'bg-bad-soft' : 'bg-card',
                ativo
                  ? acima
                    ? 'border-bad ring-2 ring-bad/20'
                    : 'border-primary ring-2 ring-primary/15'
                  : acima
                    ? 'border-bad/50 hover:border-bad'
                    : 'border-line hover:border-faint/60',
              )}
            >
              <div className="mb-2 flex items-center justify-between text-xs font-medium">
                <span className={cx('flex items-center gap-1', acima ? 'text-bad' : ativo ? 'text-primary' : 'text-muted')}>
                  {acima && <AlertTriangle className="size-3.5" aria-hidden />}
                  {t.label}
                </span>
                <span className="rounded-full bg-soft px-2 py-0.5 text-xs text-muted tabular-nums">{t.qtd}</span>
              </div>
              <Money value={t.seu} className={cx('text-[19px] sm:text-2xl', acima && 'text-bad')} />
              {!pessoaSel && !t.id && t.outros > 0.004 && <div className="mt-0.5 text-xs text-muted tabular-nums">R$ {fmt(t.outros)} é dos outros</div>}
              {pessoaSel && <div className="mt-0.5 text-xs text-muted">{pessoaSel} te deve</div>}
              {al && !pessoaSel && (
                <div className="mt-2.5">
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-soft">
                    <div
                      className={cx('h-full rounded-full', regra === 'bad' ? 'bg-bad' : regra === 'warn' ? 'bg-warn' : 'bg-good')}
                      style={{ width: `${Math.min(100, (al.pct / al.limite) * 100)}%` }}
                    />
                  </div>
                  <div className={cx('mt-1 text-xs tabular-nums', regra === 'bad' ? 'font-medium text-bad' : regra === 'warn' ? 'text-warn' : 'text-muted')}>
                    {Math.round(al.pct * 100)}% do salário · limite {Math.round(al.limite * 100)}%
                    {acima && ` · ${fmt(al.total - salario * al.limite)} acima`}
                  </div>
                </div>
              )}
            </button>
          )
        })}
      </div>

      <Card className="overflow-hidden p-0 sm:p-0">
        {/* cabeçalho: título do que está sendo visto + total, depois a busca e os filtros */}
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">
                {TIPOS.find((t) => t.id === tipo)?.label ?? 'Todos'} <span className="font-normal text-muted">em {mesCurto(mes)}</span>
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {lista.length} {lista.length === 1 ? 'lançamento' : 'lançamentos'}
                {lista.some((l) => l.de_outros) }
                {filtrando && ' · filtrado'}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-xs font-medium text-muted">Total</div>
              <Money value={total} className="text-lg" />
            </div>
          </div>

          {/* barra de filtros: busca + chips do mesmo tamanho; chip preenchido = filtro ativo */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 lg:w-80 lg:flex-none">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
              <input
                className={cx(inputCls, 'h-9 py-0 pr-9 pl-9')}
                placeholder="Buscar descrição, estabelecimento…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Buscar lançamentos"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Limpar busca"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 max-sm:p-2.5 text-faint hover:bg-soft hover:text-ink"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:flex-1">
              <FiltroChip
                rotulo="Categoria"
                value={categoria}
                onChange={setCategoria}
                opcoes={[{ value: '', label: 'Todas as categorias' }, ...categorias.map((c) => ({ value: c, label: c, cor: corCategoria(model, c) }))]}
              />
              <FiltroChip
                rotulo="Forma"
                value={forma}
                onChange={setForma}
                opcoes={[{ value: '', label: 'Todas as formas' }, ...formas.map((f) => ({ value: f, label: f, cor: formaDe(model, f)?.cor || undefined }))]}
              />
              <FiltroChip
                rotulo="Estabelecimento"
                value={estabelecimento}
                onChange={setEstabelecimento}
                opcoes={[
                  { value: '', label: 'Todos os estabelecimentos' },
                  ...estabelecimentos.map((e) => ({ value: e, label: e })),
                  ...(temSemEstab ? [{ value: SEM_ESTAB, label: 'Sem estabelecimento' }] : []),
                ]}
              />
              <FiltroChip
                rotulo="De quem"
                value={dono}
                onChange={setDono}
                opcoes={[
                  { value: '', label: 'De todos' },
                  { value: MEUS, label: 'Só o que é meu' },
                  ...pessoas.map((p) => ({ value: p, label: p })),
                ]}
                semBusca={pessoas.length < 6}
              />
              {filtrando && (
                <button
                  type="button"
                  onClick={limpar}
                  className="inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-primary transition hover:bg-primary-soft lg:ml-auto"
                >
                  <X size={14} /> Limpar filtros
                </button>
              )}
            </div>
          </div>
        </div>

        {lista.length === 0 ? (
          <div className="border-t border-line px-4 py-10 text-center sm:px-5">
            <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-soft text-faint">
              <Search size={18} />
            </div>
            <p className="text-sm font-medium text-ink">Nenhum lançamento encontrado</p>
            <p className="mt-1 text-xs text-muted">{filtrando ? 'Tente outra busca ou limpe os filtros.' : `Nada lançado em ${mesCurto(mes)} ainda.`}</p>
            {filtrando && (
              <button type="button" onClick={limpar} className="mt-3 text-xs font-semibold text-primary hover:underline">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="border-t border-line pb-2">
            {dias.map((d) => (
              <section key={d.chave} aria-label={d.titulo}>
                <div className={cx('flex items-baseline justify-between gap-3 px-4 pt-4 pb-1.5 sm:px-5', d.itens.every(fixoFuturo) && 'opacity-50')}>
                  <h3 className="min-w-0 truncate text-xs font-semibold text-ink first-letter:uppercase">
                    {d.titulo}
                    <span className="ml-1.5 font-normal text-faint">
                      {d.itens.length} {d.itens.length === 1 ? 'item' : 'itens'}
                    </span>
                  </h3>
                  <span className="shrink-0 text-xs font-medium whitespace-nowrap text-muted tabular-nums">R$ {fmt(d.total)}</span>
                </div>
                <ul>
                  {d.itens.map((l, idx) => (
                    <li key={l.id} className="relative">
                      {/* divisor começa depois do ícone */}
                      {idx > 0 && <span className="absolute top-0 right-0 left-16 h-px bg-line/70 sm:left-[4.375rem]" aria-hidden />}
                      <Item l={l} model={model} cobrancas={cobrancas.get(l.id)} onEdit={() => setEditando(l)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Card>

      <Entradas model={model} mes={mes} itens={r.entradasItens} total={r.entradas + r.saldoAnterior} onEdit={setEditandoEntrada} />

      {editando && <EditLancamentoModal lancamento={editando} onClose={() => setEditando(null)} model={model} finance={finance} />}
      {editandoEntrada && <EditEntradaModal entrada={editandoEntrada} onClose={() => setEditandoEntrada(null)} model={model} finance={finance} />}
    </div>
  )
}

/** Etiqueta curta do tipo/estado do lançamento (fica ao lado do valor, alinhada à direita). */
function etiqueta(l: Lancamento): { texto: string; tom: 'warn' | 'primary' | 'muted'; tracejada?: boolean; titulo?: string } | null {
  if (l.tipo === 'parcela') {
    const r = l.parcelas_restantes
    const texto = r === 1 ? 'última parcela' : r ? `faltam ${r}` : 'parcela'
    return { texto, tom: 'warn', tracejada: l.estimada, titulo: l.estimada ? 'Parcela estimada (ainda não está na planilha)' : undefined }
  }
  if (l.tipo === 'fixo') {
    if (l.projetado) return { texto: 'fixo', tom: 'muted', tracejada: true, titulo: 'Conta fixa estimada: edite na página Fixos' }
    return { texto: l.fixo_id ? 'fixo · ajustado' : 'fixo', tom: 'primary' }
  }
  return null
}

/** Conta fixa cujo dia de cobrança ainda não chegou: aparece mais apagada até o dia. */
const fixoFuturo = (l: Lancamento) => l.tipo === 'fixo' && !!l.data && l.data > hoje()

const TOM = {
  warn: 'bg-warn-soft text-warn border-transparent',
  primary: 'bg-primary-soft text-primary border-transparent',
  muted: 'bg-soft text-muted border-transparent',
}

function Item({ l, model, cobrancas, onEdit }: { l: Lancamento; model: Model; cobrancas?: Receber[]; onEdit: () => void }) {
  const cor = corCategoria(model, l.categoria)
  const corForma = formaDe(model, l.forma_pagamento)?.cor
  const tag = etiqueta(l)
  const estimado = l.projetado || l.estimada
  const futuro = fixoFuturo(l)
  const deOutro = !!l.de_outros
  const dividido = l.valor_cheio !== undefined

  return (
    <button
      type="button"
      onClick={onEdit}
      disabled={l.projetado}
      title={deOutro ? 'De outra pessoa: só anotado, não soma nos seus totais' : futuro ? `Ainda não cobrado: cai em ${l.data.split('-').reverse().slice(0, 2).join('/')}` : (tag?.titulo ?? 'Editar')}
      className={cx((futuro || deOutro) && 'opacity-50', "group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors enabled:hover:bg-soft/70 focus-visible:bg-soft/70 focus-visible:outline-none sm:gap-3.5 sm:px-5")}
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
        style={{ background: `color-mix(in srgb, ${cor} 14%, transparent)`, color: cor }}
        aria-hidden
      >
        {l.categoria.charAt(0).toUpperCase()}
      </span>

      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-sm font-medium', estimado ? 'text-muted' : 'text-ink')}>{l.descricao}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <span className="truncate">{l.categoria}</span>
          <span className="text-faint" aria-hidden>
            ·
          </span>
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: corForma || 'var(--color-faint)' }} aria-hidden />
          <span className="truncate">{l.forma_pagamento || 'sem forma'}</span>
          {cobrancas?.length ? (
            <>
              <span className="text-faint" aria-hidden>
                ·
              </span>
              <span
                className={cx('flex shrink-0 items-center gap-1 font-medium', cobrancas.every((c) => c.recebido) ? 'text-good' : 'text-primary')}
                title={cobrancas.map((c) => `${c.pessoa}: R$ ${fmt(c.valor)}${c.recebido ? ' (recebido)' : ''}`).join(' · ')}
              >
                <HandCoins size={12} aria-hidden />
                {cobrancas.some((c) => c.valor < 0) ? 'abatido de ' : ''}
                {[...new Set(cobrancas.map((c) => c.pessoa))].join(', ')} · R$ {fmt(Math.abs(cobrancas.reduce((a, c) => a + c.valor, 0)))}
              </span>
            </>
          ) : null}
        </span>
      </span>

      <span className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={cx('text-sm font-semibold whitespace-nowrap tabular-nums', estimado ? 'text-muted' : 'text-ink')}
          title={dividido ? `Sua parte. No ${l.forma_pagamento || 'pagamento'} cai o valor cheio: R$ ${fmt(l.valor_cheio!)}` : undefined}
        >
          R$ {fmt(l.valor)}
        </span>
        {deOutro && <span className="text-xs leading-4 whitespace-nowrap text-muted">de outra pessoa</span>}
        {dividido && <span className="text-xs leading-4 whitespace-nowrap text-muted tabular-nums">de R$ {fmt(l.valor_cheio!)}</span>}
        {tag && (
          <span
            className={cx(
              'rounded-full border px-1.5 py-px text-xs leading-4 font-medium whitespace-nowrap',
              TOM[tag.tom],
              tag.tracejada && 'border-dashed border-current/40 bg-transparent',
            )}
          >
            {tag.texto}
            {tag.tracejada && ' · estimado'}
          </span>
        )}
      </span>

      <ChevronRight
        size={16}
        aria-hidden
        className={cx('hidden shrink-0 text-faint transition sm:block', l.projetado ? 'invisible' : 'opacity-0 group-hover:translate-x-0.5 group-hover:opacity-100')}
      />
    </button>
  )
}

/** Entradas do mês (salário, extras): ficam separadas das saídas e podem ser editadas. */
function Entradas({ model, mes, itens, total, onEdit }: { model: Model; mes: string; itens: Entrada[]; total: number; onEdit: (e: Entrada) => void }) {
  const fixas = new Set(model.entradasFixas.filter((f) => f.ativo).map((f) => f.descricao.toLowerCase()))
  const lista = [...itens].sort((a, b) => Number(!!a.projetado) - Number(!!b.projetado) || ordemAlfabetica(a.descricao, b.descricao))

  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className="flex items-end justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">
            Entradas <span className="font-normal text-muted">em {mesCurto(mes)}</span>
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {lista.length} {lista.length === 1 ? 'entrada' : 'entradas'} · use Adicionar → Entrada para lançar um extra
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs font-medium text-muted">Total</div>
          <Money value={total} className="text-lg text-good" />
        </div>
      </div>

      {lista.length === 0 ? (
        <p className="border-t border-line px-4 py-6 text-center text-xs text-muted sm:px-5">Nenhuma entrada em {mesCurto(mes)}.</p>
      ) : (
        <ul className="border-t border-line pb-2">
          {lista.map((e, idx) => {
            const sobra = ehSobraAnterior(e)
            const fixa = !sobra && (e.projetado || fixas.has(e.descricao.toLowerCase()))
            // mês futuro: o valor da entrada fixa já é o valor do mês, não uma estimativa a confirmar
            const aConfirmar = e.projetado && mes <= mesAtual()
            return (
              <li key={e.id} className="relative">
                {idx > 0 && <span className="absolute top-0 right-0 left-16 h-px bg-line/70 sm:left-[4.375rem]" aria-hidden />}
                <button
                  type="button"
                  onClick={() => onEdit(e)}
                  disabled={e.projetado}
                  title={aConfirmar ? 'Entrada fixa estimada: confirme no card de Saldo ou edite na página Fixos' : e.projetado ? 'Entrada fixa: o valor vem da página Fixos' : 'Editar'}
                  className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors enabled:hover:bg-soft/70 focus-visible:bg-soft/70 focus-visible:outline-none sm:gap-3.5 sm:px-5"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-good-soft text-good" aria-hidden>
                    <ArrowDownLeft size={18} />
                  </span>
                  <span className={cx('min-w-0 flex-1 truncate text-sm font-medium', aConfirmar ? 'text-muted' : 'text-ink')}>{e.descricao}</span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className={cx('text-sm font-semibold whitespace-nowrap tabular-nums', aConfirmar ? 'text-muted' : 'text-good')}>R$ {fmt(e.valor)}</span>
                    <span
                      className={cx(
                        'rounded-full border px-1.5 py-px text-xs leading-4 font-medium whitespace-nowrap',
                        fixa ? TOM.primary : TOM.muted,
                        aConfirmar && 'border-dashed border-current/40 bg-transparent',
                      )}
                    >
                      {sobra ? 'mês anterior' : fixa ? 'fixa' : 'extra'}
                      {aConfirmar && ' · estimado'}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden
                    className={cx('hidden shrink-0 text-faint transition sm:block', e.projetado ? 'invisible' : 'opacity-0 group-hover:translate-x-0.5 group-hover:opacity-100')}
                  />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
