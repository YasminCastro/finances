import { HandCoins, X } from 'lucide-react'
import { brl, dividirParcelas } from '../lib/finance'
import { num } from '../lib/model'
import type { Model } from '../lib/model'
import type { Cobranca } from '../lib/store'
import { Dropdown } from './Dropdown'
import { Field, cx } from './kit'
import { MoneyInput } from './MoneyInput'

/** igual: você e as pessoas dividem em partes iguais; tudo: só elas pagam; outro: valor de cada uma */
export type Divisao = 'igual' | 'tudo' | 'outro'
export interface CobrancaForm {
  ativo: boolean
  pessoas: string[]
  divisao: Divisao
  /** valor de cada pessoa (texto do campo), na divisão "outro" */
  valores: Record<string, string>
}

export const COBRANCA_VAZIA: CobrancaForm = { ativo: false, pessoas: [], divisao: 'igual', valores: {} }

/** Pessoas já usadas em cobranças e rodízios (sugestões do campo). */
export function pessoasConhecidas(model: Model) {
  const eus = new Set(model.rodizios.map((r) => r.eu.toLowerCase()))
  const nomes = [...model.receber.map((r) => r.pessoa), ...model.rodizios.flatMap((r) => r.membros)].filter((n) => n && !eus.has(n.toLowerCase()))
  return [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** Quanto cada pessoa deve (na ordem de `pessoas`), a partir do formulário e do total da compra. */
export function valoresDaCobranca(c: CobrancaForm, total: number) {
  const n = c.pessoas.length
  if (!n) return []
  // o centavo que sobra da divisão fica com você (igual) ou com a primeira pessoa (tudo)
  if (c.divisao === 'igual') return dividirParcelas(total, n + 1).slice(1)
  if (c.divisao === 'tudo') return dividirParcelas(total, n)
  return c.pessoas.map((p) => num(c.valores[p] ?? ''))
}

/** Valida e monta as cobranças; devolve string com o erro, ou undefined quando não há cobrança. */
export function montarCobranca(c: CobrancaForm, total: number): Cobranca[] | string | undefined {
  if (!c.ativo) return undefined
  if (!c.pessoas.length) return 'Escolha de quem cobrar.'
  const vs = valoresDaCobranca(c, total)
  const semValor = c.pessoas.find((_, i) => !(vs[i] > 0))
  if (semValor) return `Informe quanto ${semValor} te deve.`
  if (vs.reduce((a, v) => a + v, 0) > total + 0.001) return 'A parte das outras pessoas não pode passar do valor da compra.'
  return c.pessoas.map((pessoa, i) => ({ pessoa, valor: vs[i] }))
}

export function CobrancaFields({
  model,
  value,
  onChange,
  total,
  parcelas = 1,
}: {
  model: Model
  value: CobrancaForm
  onChange: (c: CobrancaForm) => void
  total: number
  parcelas?: number
}) {
  const set = (patch: Partial<CobrancaForm>) => onChange({ ...value, ...patch })
  const n = value.pessoas.length
  const vs = valoresDaCobranca(value, total)
  const deles = vs.reduce((a, v) => a + v, 0)
  const escolhidas = new Set(value.pessoas.map((p) => p.toLowerCase()))
  const sugestoes = pessoasConhecidas(model).filter((p) => !escolhidas.has(p.toLowerCase()))

  function adicionar(nome: string) {
    const p = nome.trim()
    if (!p || escolhidas.has(p.toLowerCase())) return
    set({ pessoas: [...value.pessoas, p] })
  }
  function remover(p: string) {
    const { [p]: _, ...valores } = value.valores
    set({ pessoas: value.pessoas.filter((x) => x !== p), valores })
  }

  const divisoes: [Divisao, string][] = [
    ['igual', n > 1 ? 'Dividir igual' : 'Metade'],
    ['tudo', n > 1 ? 'Tudo deles' : 'Tudo'],
    ['outro', 'Outro valor'],
  ]

  return (
    <div className={cx('rounded-2xl border p-3 transition', value.ativo ? 'border-primary/40 bg-primary-soft/40' : 'border-line')}>
      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-(--color-primary)" checked={value.ativo} onChange={(e) => set({ ativo: e.target.checked })} />
        <span>
          <span className="flex items-center gap-1.5 font-semibold">
            <HandCoins size={15} className="text-primary" /> É de outra pessoa
          </span>
          <span className="block text-xs text-muted">Vira um item a receber, e nos seus limites conta só a sua parte.</span>
        </span>
      </label>

      {value.ativo && (
        <div className="mt-3 space-y-3">
          <Field label="Quem te deve">
            <div className="space-y-2">
              {value.pessoas.map((p, i) => (
                <div key={p} className="flex items-center gap-2 rounded-xl border border-line bg-card px-2.5 py-1.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden>
                    {p.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p}</span>
                  {value.divisao === 'outro' ? (
                    <MoneyInput
                      className="w-32"
                      ariaLabel={`Valor que ${p} te deve`}
                      value={value.valores[p] ?? ''}
                      onChange={(x) => set({ valores: { ...value.valores, [p]: x } })}
                    />
                  ) : (
                    total > 0 && <span className="text-sm whitespace-nowrap tabular-nums text-muted">{brl(vs[i] ?? 0)}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => remover(p)}
                    className="rounded-lg p-1 text-muted transition hover:bg-soft hover:text-ink"
                    aria-label={`Tirar ${p}`}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
              <Dropdown
                value=""
                onChange={adicionar}
                opcoes={sugestoes.map((p) => ({ value: p, label: p }))}
                placeholder={n ? 'Adicionar outra pessoa' : 'Escolha ou digite um nome'}
                criar={(t) => `Adicionar "${t}"`}
                vazio="Digite um nome para adicionar."
              />
            </div>
          </Field>

          {n > 0 && (
            <Field label="Como dividir">
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-soft p-1">
                {divisoes.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => set({ divisao: id })}
                    className={cx('rounded-lg py-1.5 text-xs font-semibold', value.divisao === id ? 'bg-card text-ink shadow-sm' : 'text-muted')}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>
          )}

          {total > 0 && n > 0 && deles > 0 && (
            <p className="text-xs text-muted">
              {n === 1 ? `${value.pessoas[0]} te deve` : `${n} pessoas te devem`} <b className="text-ink">{brl(deles)}</b>
              {parcelas > 1 && <> ({parcelas}× junto com as parcelas)</>}. Sua parte:{' '}
              <b className={cx(deles > total + 0.001 ? 'text-bad' : 'text-ink')}>{brl(total - deles)}</b>.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
