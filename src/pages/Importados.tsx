import { Check, ChevronRight, CopyCheck, EyeOff, Undo2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { COBRANCA_VAZIA, CobrancaFields, montarCobranca } from '../components/CobrancaFields'
import type { CobrancaForm } from '../components/CobrancaFields'
import { Dropdown } from '../components/Dropdown'
import { EstabelecimentoInput } from '../components/EstabelecimentoInput'
import { MoneyInput } from '../components/MoneyInput'
import { Button, Card, Field, Money, cx, inputCls } from '../components/kit'
import { MonthPicker } from '../components/pickers'
import { brl, dataCurta, formaDe, hoje, mesCurto } from '../lib/finance'
import { categoriaDoBanco, categoriaPelaDescricao, formaPeloCartao, jaLancado, lerParcela, mesSugerido, sugestao } from '../lib/importados'
import { corCategoria, normEstabelecimento, num } from '../lib/model'
import type { Lancamento, Model, Pendente } from '../lib/model'
import type { Finance } from '../lib/store'
import { escFecha } from '../lib/utils'

/** Lembra, neste navegador, qual forma de pagamento corresponde a cada cartão do banco. */
const chaveForma = (cartao: string) => `finances:forma-do-cartao:${cartao}`

function formaInicial(model: Model, p: Pendente) {
  let salva = p.forma_pagamento
  try {
    salva ||= localStorage.getItem(chaveForma(p.cartao)) ?? ''
  } catch {
    /* sem localStorage */
  }
  // o que você escolheu antes vale mais que o reconhecimento pelo nome
  return formaDeNome(model, salva) || (formaPeloCartao(model, p.cartao) ?? '')
}

const formaDeNome = (model: Model, nome: string) => model.formas.find((f) => f.nome.toLowerCase() === nome.toLowerCase())?.nome ?? ''

const diaFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

function rotuloDia(data: string) {
  if (data === hoje()) return 'Hoje'
  const [y, m, d] = data.split('-').map(Number)
  const s = diaFmt.format(new Date(y, m - 1, d))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** O que a revisão vai sugerir para a compra (também usado para mostrar na lista). */
function sugerido(model: Model, p: Pendente) {
  const s = sugestao(model, lerParcela(p).descricao)
  return {
    forma: formaInicial(model, p),
    estabelecimento: s.estabelecimento,
    categoria:
      s.categoria ??
      categoriaPelaDescricao(model, p.descricao) ??
      categoriaDoBanco(model, p.categoria_banco) ??
      model.categorias.find((c) => c.nome === 'Outros')?.nome ??
      model.categorias[0]?.nome ??
      '',
  }
}

type Item = ReturnType<typeof sugerido> & { p: Pendente; repetido?: Lancamento }

const soma = (itens: Item[]) => itens.reduce((a, i) => a + i.p.valor, 0)
const caixa = 'size-4 shrink-0 cursor-pointer accent-(--color-primary)'

export function Importados({ model, finance }: { model: Model; finance: Finance }) {
  const [revisando, setRevisando] = useState<string | null>(null)
  const [verIgnorados, setVerIgnorados] = useState(false)
  const [selecao, setSelecao] = useState<Set<string>>(new Set())

  const situacao = verIgnorados ? 'ignorado' : 'pendente'
  const itens: Item[] = model.pendentes
    .filter((p) => p.situacao === situacao)
    .sort((a, b) => b.data.localeCompare(a.data))
    .map((p) => {
      const s = sugerido(model, p)
      return { ...s, p, repetido: verIgnorados ? undefined : jaLancado(model, p, s.forma, mesSugerido(model, s.forma, p.data)) }
    })
  const repetidos = itens.filter((i) => i.repetido)
  const marcadas = itens.filter((i) => selecao.has(i.p.id))
  const todas = itens.length > 0 && marcadas.length === itens.length
  const contagem = (s: Pendente['situacao']) => model.pendentes.filter((p) => p.situacao === s).length
  const dias = [...new Set(itens.map((i) => i.p.data))].map((data) => ({ data, itens: itens.filter((i) => i.p.data === data) }))
  const emRevisao = itens.find((i) => i.p.id === revisando)?.p

  function alternar(ids: string[], marcar: boolean) {
    setSelecao((s) => {
      const n = new Set(s)
      for (const id of ids) {
        if (marcar) n.add(id)
        else n.delete(id)
      }
      return n
    })
  }
  async function mover(ps: Pendente[]) {
    if (await finance.actions.situacaoPendentes(ps, verIgnorados ? 'pendente' : 'ignorado')) setSelecao(new Set())
  }

  return (
    <div className="space-y-4">
      {/* abas: o que falta revisar e o que foi ignorado */}
      <div className="inline-flex rounded-2xl border border-line bg-card p-1" role="tablist">
        {([false, true] as const).map((ig) => (
          <button
            key={String(ig)}
            type="button"
            role="tab"
            aria-selected={verIgnorados === ig}
            onClick={() => {
              setSelecao(new Set())
              setVerIgnorados(ig)
            }}
            className={cx(
              'flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition max-sm:py-3',
              verIgnorados === ig ? 'bg-primary-soft text-primary' : 'text-muted hover:text-ink',
            )}
          >
            {ig ? 'Ignoradas' : 'Para revisar'}
            <span className="rounded-full bg-soft px-2 py-0.5 text-xs text-muted tabular-nums">{contagem(ig ? 'ignorado' : 'pendente')}</span>
          </button>
        ))}
      </div>

      {repetidos.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-3">
          <CopyCheck size={18} className="shrink-0 text-warn" aria-hidden />
          <p className="min-w-40 flex-1 text-sm text-ink">
            <b>{repetidos.length}</b> {repetidos.length === 1 ? 'compra parece já estar lançada' : 'compras parecem já estar lançadas'}.
          </p>
          <Button disabled={finance.busy} onClick={() => mover(repetidos.map((i) => i.p))}>
            Ignorar {repetidos.length === 1 ? 'essa' : 'essas'}
          </Button>
        </div>
      )}

      <Card className="overflow-hidden p-0 sm:p-0">
        {!itens.length ? (
          <div className="px-4 py-12 text-center">
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-good-soft text-good">
              <Check size={20} />
            </div>
            <p className="text-sm font-semibold text-ink">{verIgnorados ? 'Nenhuma compra ignorada' : 'Tudo revisado'}</p>
            <p className="mt-1 text-xs text-muted">
              {verIgnorados ? 'O que você ignorar aparece aqui e pode ser restaurado.' : 'As compras novas do cartão chegam todo dia pela manhã.'}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-muted">
                <input
                  type="checkbox"
                  className={caixa}
                  checked={todas}
                  ref={(el) => {
                    if (el) el.indeterminate = marcadas.length > 0 && !todas
                  }}
                  onChange={() => alternar(itens.map((i) => i.p.id), !todas)}
                />
                Selecionar todas
              </label>
              <div className="text-right">
                <div className="text-xs font-medium text-muted">Total</div>
                <Money value={soma(itens)} className="text-lg" />
              </div>
            </div>

            <div className="border-t border-line pb-2">
              {dias.map((d) => (
                <section key={d.data} aria-label={rotuloDia(d.data)}>
                  <div className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-1.5 sm:px-5">
                    <h3 className="min-w-0 truncate text-xs font-semibold text-ink">{rotuloDia(d.data)}</h3>
                    <span className="shrink-0 text-xs font-medium whitespace-nowrap text-muted tabular-nums">{brl(soma(d.itens))}</span>
                  </div>
                  <ul>
                    {d.itens.map((i) => (
                      <Linha
                        key={i.p.id}
                        model={model}
                        item={i}
                        marcada={selecao.has(i.p.id)}
                        onMarcar={(m) => alternar([i.p.id], m)}
                        onRevisar={verIgnorados ? undefined : () => setRevisando(i.p.id)}
                        onRestaurar={verIgnorados ? () => mover([i.p]) : undefined}
                        ocupado={finance.busy}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* barra presa ao rodapé da tela (no celular, acima da navegação); o espaço evita cobrir o último item */}
      {marcadas.length > 0 && <div className="h-16" aria-hidden />}
      {marcadas.length > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-card py-2.5 pr-2.5 pl-4 shadow-xl lg:bottom-5 lg:left-64">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink">
              {marcadas.length} {marcadas.length === 1 ? 'selecionada' : 'selecionadas'}
            </div>
            <div className="text-xs text-muted tabular-nums">{brl(soma(marcadas))}</div>
          </div>
          <div className="flex gap-1.5">
            <Button variant="ghost" onClick={() => setSelecao(new Set())}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={finance.busy} onClick={() => mover(marcadas.map((i) => i.p))}>
              {verIgnorados ? <Undo2 size={15} /> : <EyeOff size={15} />}
              {verIgnorados ? 'Restaurar' : 'Ignorar'}
            </Button>
          </div>
        </div>
      )}

      {emRevisao && <Revisao model={model} finance={finance} p={emRevisao} onClose={() => setRevisando(null)} />}
    </div>
  )
}

function Linha({
  model,
  item: { p, categoria, forma, repetido },
  marcada,
  onMarcar,
  onRevisar,
  onRestaurar,
  ocupado,
}: {
  model: Model
  item: Item
  marcada: boolean
  onMarcar: (m: boolean) => void
  onRevisar?: () => void
  onRestaurar?: () => void
  ocupado: boolean
}) {
  const parc = lerParcela(p)
  const cor = corCategoria(model, categoria)
  const corForma = formaDe(model, forma)?.cor
  const Corpo = onRevisar ? 'button' : 'div'
  return (
    <li className={cx('flex items-center transition-colors', marcada ? 'bg-primary-soft/60' : onRevisar && 'hover:bg-soft/70')}>
      {/* área de toque maior que a caixa */}
      <label className="flex cursor-pointer self-stretch pr-1 pl-4 sm:pl-5">
        <input type="checkbox" className={cx(caixa, 'self-center')} checked={marcada} onChange={(e) => onMarcar(e.target.checked)} aria-label={`Selecionar ${parc.descricao}`} />
      </label>
      <Corpo
        {...(onRevisar ? { type: 'button' as const, onClick: onRevisar, title: 'Revisar e lançar' } : {})}
        className={cx(
          'group flex min-w-0 flex-1 items-center gap-3 py-3 pr-3 pl-2 text-left sm:gap-3.5 sm:pr-4',
          onRevisar && 'cursor-pointer focus-visible:bg-soft focus-visible:outline-none',
        )}
      >
        <span
          className="hidden size-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold min-[400px]:flex"
          style={{ background: `color-mix(in srgb, ${cor} 14%, transparent)`, color: cor }}
          aria-hidden
        >
          {categoria.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{parc.descricao}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <span className="truncate">{categoria}</span>
            <span className="text-faint" aria-hidden>
              ·
            </span>
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: corForma || 'var(--color-faint)' }} aria-hidden />
            <span className="truncate">{forma || p.cartao}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={cx('text-sm font-semibold whitespace-nowrap tabular-nums', p.valor < 0 ? 'text-good' : 'text-ink')}>{brl(p.valor)}</span>
          {repetido ? (
            <span
              className="rounded-full bg-warn-soft px-1.5 py-px text-xs leading-4 font-medium whitespace-nowrap text-warn"
              title={`Parece ser: ${repetido.descricao} (${brl(repetido.valor)}, ${mesCurto(repetido.mes_ref)})`}
            >
              já lançada?
            </span>
          ) : parc.total > 0 ? (
            <span className="rounded-full bg-soft px-1.5 py-px text-xs leading-4 font-medium whitespace-nowrap text-muted">
              parcela {parc.parcela}/{parc.total}
            </span>
          ) : null}
        </span>
        {onRevisar && <ChevronRight size={16} className="shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />}
      </Corpo>
      {onRestaurar && (
        <Button variant="ghost" className="mr-2 shrink-0 px-2 text-xs sm:mr-3" disabled={ocupado} onClick={onRestaurar} title="Voltar para revisar">
          <Undo2 size={15} /> <span className="hidden sm:inline">Restaurar</span>
        </Button>
      )}
    </li>
  )
}

function Revisao({ model, finance, p, onClose }: { model: Model; finance: Finance; p: Pendente; onClose: () => void }) {
  const parc = lerParcela(p)
  const [f, setF] = useState(() => {
    const s = sugerido(model, p)
    return {
      descricao: parc.descricao,
      valor: p.valor.toFixed(2).replace('.', ','),
      categoria: s.categoria,
      forma_pagamento: s.forma,
      estabelecimento: s.estabelecimento,
      /** '' = automático (sai da data e do fechamento da fatura) */
      mes_ref: '',
    }
  })
  const [cobranca, setCobranca] = useState<CobrancaForm>(COBRANCA_VAZIA)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }))

  const valor = num(f.valor)
  const mes = f.mes_ref || mesSugerido(model, f.forma_pagamento, p.data)
  // desta parcela em diante; as anteriores já passaram
  const restantes = parc.total ? parc.total - parc.parcela + 1 : 1
  const total = Math.round(valor * restantes * 100) / 100

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => escFecha(e, onClose)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const repetido = jaLancado(model, p, f.forma_pagamento, mes)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    if (!f.descricao.trim()) return setErr('Preencha a descrição.')
    if (!valor) return setErr('Informe um valor.')
    if (!f.forma_pagamento) return setErr('Escolha a forma de pagamento.')
    const cobr = montarCobranca(cobranca, total)
    if (typeof cobr === 'string') return setErr(cobr)
    const comum = {
      descricao: f.descricao.trim(),
      categoria: f.categoria,
      forma_pagamento: f.forma_pagamento,
      estabelecimento: normEstabelecimento(model, f.estabelecimento),
    }
    const ok = await finance.actions.aprovarPendente(
      p,
      parc.total
        ? { parcelado: { ...comum, valor_total: total, total_parcelas: restantes, mes_primeira_parcela: mes, data_compra: p.data_compra || p.data, cobranca: cobr } }
        : { gasto: { ...comum, valor, mes_ref: mes, data: p.data }, cobranca: cobr },
      f.categoria,
    )
    if (!ok) return
    try {
      localStorage.setItem(chaveForma(p.cartao), f.forma_pagamento)
    } catch {
      /* sem localStorage */
    }
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-card p-5 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">Revisar compra</h2>
            <p className="mt-0.5 text-xs break-words text-muted">
              {dataCurta(p.data)} · {p.descricao} · {p.cartao}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 max-sm:p-3 text-muted hover:bg-soft" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          {repetido && (
            <div className="rounded-xl bg-warn-soft px-3 py-2 text-xs text-ink">
              Parece já lançada: <b>{repetido.descricao}</b> ({brl(repetido.valor)}, {mesCurto(repetido.mes_ref)}).
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Descrição">
              <input className={inputCls} value={f.descricao} onChange={(e) => set('descricao')(e.target.value)} />
            </Field>
            <Field label={parc.total ? 'Valor da parcela' : 'Valor (R$)'}>
              <MoneyInput value={f.valor} onChange={set('valor')} negativo />
            </Field>
            <Field label="Categoria">
              <Dropdown value={f.categoria} onChange={set('categoria')} opcoes={model.categorias.map((c) => ({ value: c.nome, label: c.nome, cor: c.cor }))} />
            </Field>
            <Field label="Forma de pagamento">
              <Dropdown
                value={f.forma_pagamento}
                onChange={set('forma_pagamento')}
                opcoes={model.formas.map((c) => ({ value: c.nome, label: c.nome, cor: c.cor || undefined }))}
              />
            </Field>
            <Field label="Mês de referência">
              <MonthPicker value={mes} onChange={set('mes_ref')} />
            </Field>
            <EstabelecimentoInput model={model} value={f.estabelecimento} onChange={set('estabelecimento')} />
          </div>
          {parc.total > 0 && (
            <p className="rounded-xl bg-soft px-3 py-2 text-xs text-muted">
              Parcela {parc.parcela} de {parc.total}: vai criar {restantes} parcela(s) de {brl(valor)} a partir de {mesCurto(mes)}.
            </p>
          )}
          <CobrancaFields model={model} value={cobranca} onChange={setCobranca} total={total} parcelas={parc.total ? restantes : undefined} />
        </div>

        {(err || finance.error) && <div className="mt-4 rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">{err || finance.error}</div>}
        <div className="sheet-footer mt-6 flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            disabled={finance.busy}
            onClick={async () => {
              if (await finance.actions.situacaoPendentes([p], 'ignorado')) onClose()
            }}
          >
            <EyeOff size={15} /> Ignorar
          </Button>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancelar</Button>
            <Button type="submit" variant="primary" disabled={finance.busy}>
              {finance.busy ? 'Salvando…' : 'Lançar'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
