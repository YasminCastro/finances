import { ArrowDownRight, ArrowUpRight, CornerDownRight, Wallet } from 'lucide-react'
import { useState } from 'react'
import { addMeses, brl, fmt, mesAtual, mesCurto, nomeMes, pct } from '../../lib/finance'
import type { ResumoMes } from '../../lib/finance'
import { num } from '../../lib/model'
import type { Entrada } from '../../lib/model'
import { Button, Card, Money, cx } from '../kit'
import { MoneyInput } from '../MoneyInput'

export interface PontoHistorico {
  mes: string
  entradas: number
  saidas: number
  saldo: number
}

/** Sobra do mês anterior: o que dá para trazer e o que já foi trazido. */
export interface SobraAnterior {
  /** quanto ficou no mês anterior sem investir */
  disponivel: number
  /** entrada que já trouxe a sobra para este mês */
  trazida: Entrada | null
}

export function SaldoCard({
  r,
  mes,
  historico,
  sobraAnterior,
  onLancarEntradas,
  onTrazerSobra,
  busy,
}: {
  r: ResumoMes
  mes: string
  historico: PontoHistorico[]
  sobraAnterior: SobraAnterior
  onLancarEntradas: (itens: { descricao: string; valor: number }[]) => void
  onTrazerSobra: (valor: number, atual: Entrada | null) => Promise<boolean>
  busy: boolean
}) {
  // o que o mês tem para gastar: a renda e a sobra trazida do mês anterior
  const recursos = r.entradas + r.saldoAnterior
  const base = Math.max(recursos, r.saidas + r.levado, 1)
  const sobra = Math.max(r.saldo, 0)
  const segs = [
    { label: 'Fixos', valor: r.fixos, cor: 'var(--color-seg-1)' },
    { label: 'Parcelas', valor: r.parcelas, cor: 'var(--color-seg-2)' },
    { label: 'Gastos do mês', valor: r.gastos, cor: 'var(--color-seg-3)' },
  ]
  const livre = recursos > 0 ? r.saldo / recursos : 0
  const positivo = r.saldo >= 0
  const mesAnt = nomeMes(addMeses(mes, -1)).toLowerCase()
  const mesSeg = nomeMes(addMeses(mes, 1)).toLowerCase()
  // sugere trazer a sobra no mês corrente, ou num mês passado que ficou negativo
  const sugerirSobra =
    !sobraAnterior.trazida && sobraAnterior.disponivel > 0 && (mes === mesAtual() || (mes < mesAtual() && r.saldo < 0))

  return (
    <Card className="flex flex-col lg:col-span-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold">
            Saldo previsto
            <span className="ml-1.5 text-xs font-medium text-muted">· {nomeMes(mes)}</span>
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Money value={r.saldo} className="text-5xl" tone={positivo ? 'default' : 'bad'} />
            <div className="border-line sm:border-l sm:pl-5">
              <div className={cx('flex items-center gap-1 text-sm font-semibold', positivo ? 'text-good' : 'text-bad')}>
                {positivo ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
                {recursos > 0 ? `${pct(Math.abs(livre))} das entradas ${positivo ? 'livre' : 'acima'}` : 'sem entradas no mês'}
              </div>
              <div className="text-sm text-muted">valor estimado após pagar todas as contas</div>
            </div>
          </div>
        </div>
        <div className="hidden size-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary sm:flex">
          <Wallet size={28} strokeWidth={1.7} />
        </div>
      </div>

      <div className="mt-6 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-soft">
        {segs.map((s) =>
          s.valor > 0 ? (
            <div key={s.label} title={`${s.label}: ${brl(s.valor)}`} style={{ width: `${(s.valor / base) * 100}%`, background: s.cor }} />
          ) : null,
        )}
        {r.levado > 0 && (
          <div title={`Levado para ${mesSeg}: ${brl(r.levado)}`} className="bg-faint/60" style={{ width: `${(r.levado / base) * 100}%` }} />
        )}
        {sobra > 0 && <div title={`Sobra: ${brl(sobra)}`} className="bg-good" style={{ width: `${(sobra / base) * 100}%` }} />}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
        <Legend label={r.entradasProjetadas && mes <= mesAtual() ? 'Entradas (estimadas)' : 'Entradas'} valor={brl(r.entradas)} />
        {r.saldoAnterior > 0 && <Legend label={`Sobra de ${mesAnt}`} valor={`+ ${brl(r.saldoAnterior)}`} tone="text-good" />}
        {segs.map((s) => (
          <Legend
            key={s.label}
            label={s.label}
            dot={s.cor}
            valor={`− ${brl(s.valor)}`}
            extra={recursos > 0 ? pct(s.valor / recursos) : undefined}
          />
        ))}
        {r.levado > 0 && <Legend label={`Levado p/ ${mesSeg}`} dot="var(--color-faint)" valor={`− ${brl(r.levado)}`} />}
        <Legend
          label="= Sobra"
          dot="var(--color-good)"
          valor={brl(r.saldo)}
          strong
          tone={positivo ? 'text-good' : 'text-bad'}
          extra={recursos > 0 ? pct(livre) : undefined}
        />
      </div>

      {(sobraAnterior.trazida || sugerirSobra) && (
        <SobraDoMesAnterior
          key={(sobraAnterior.trazida?.id ?? '') + sobraAnterior.trazida?.valor + sobraAnterior.disponivel}
          mesAnt={mesAnt}
          mes={nomeMes(mes).toLowerCase()}
          disponivel={sobraAnterior.disponivel}
          trazida={sobraAnterior.trazida}
          busy={busy}
          onSalvar={(v) => onTrazerSobra(v, sobraAnterior.trazida)}
        />
      )}

      <Historico pontos={historico} mes={mes} />

      {/* meses futuros usam o valor da entrada fixa automaticamente: só pede confirmação a partir do mês corrente */}
      {r.entradasProjetadas && mes <= mesAtual() && (
        <EntradasEstimadas
          key={r.entradasItens.map((e) => e.id + e.valor).join()}
          itens={r.entradasItens.filter((e) => e.projetado)}
          busy={busy}
          onConfirmar={onLancarEntradas}
        />
      )}

      <div className="mt-5 border-t border-line pt-4 text-right text-sm text-muted">
        Investido no mês: <b className="text-ink">{brl(r.investido)}</b>
      </div>
    </Card>
  )
}

/**
 * Sobra do mês anterior: sugere trazer o que ficou sem investir (valor editável) ou, se já foi trazida,
 * mostra o valor com a opção de editar ou desfazer.
 */
function SobraDoMesAnterior({
  mesAnt,
  mes,
  disponivel,
  trazida,
  busy,
  onSalvar,
}: {
  mesAnt: string
  mes: string
  disponivel: number
  trazida: Entrada | null
  busy: boolean
  onSalvar: (valor: number) => Promise<boolean>
}) {
  const [editando, setEditando] = useState(!trazida)
  const [valor, setValor] = useState(() => fmt(trazida?.valor ?? disponivel))

  if (trazida && !editando)
    return (
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-soft/60 p-3 text-sm">
        <CornerDownRight size={16} className="shrink-0 text-good" aria-hidden />
        <span className="flex-1">
          Trazido de {mesAnt}: <b className="text-good">{brl(trazida.valor)}</b>
          {disponivel > 0 && Math.abs(disponivel - trazida.valor) >= 0.01 && (
            <span className="text-muted"> · sobraram {brl(disponivel)} em {mesAnt}</span>
          )}
        </span>
        <Button className="py-1.5 text-xs" disabled={busy} onClick={() => setEditando(true)}>
          Editar
        </Button>
      </div>
    )

  return (
    <div className="mt-5 rounded-2xl border border-good/30 bg-good-soft/50 p-3 text-sm">
      <div className="mb-2 text-muted">
        {disponivel > 0 ? (
          <>
            Sobraram <b className="text-ink">{brl(disponivel)}</b> em {mesAnt} sem investir. Quanto disso você trouxe para {mes}?
          </>
        ) : (
          <>Quanto da sobra de {mesAnt} você trouxe para {mes}?</>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <MoneyInput value={valor} onChange={setValor} className="w-36" ariaLabel={`Valor trazido de ${mesAnt}`} />
        <Button
          variant="primary"
          disabled={busy || (!trazida && !num(valor))}
          className="py-1.5 text-xs"
          onClick={async () => {
            if ((await onSalvar(num(valor))) && trazida) setEditando(false)
          }}
        >
          {trazida ? 'Salvar' : `Trazer para ${mes}`}
        </Button>
        {trazida && (
          <>
            <Button className="py-1.5 text-xs" disabled={busy} onClick={() => setEditando(false)}>
              Cancelar
            </Button>
            <Button variant="ghost" className="py-1.5 text-xs text-bad hover:bg-bad-soft hover:text-bad" disabled={busy} onClick={() => onSalvar(0)}>
              Desfazer
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

function EntradasEstimadas({
  itens,
  busy,
  onConfirmar,
}: {
  itens: Entrada[]
  busy: boolean
  onConfirmar: (itens: { descricao: string; valor: number }[]) => void
}) {
  const [valores, setValores] = useState(() => itens.map((e) => fmt(e.valor)))
  return (
    <div className="mt-5 rounded-2xl border border-warn/30 bg-warn-soft/50 p-3 text-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">entrada estimada</span>
        <span className="text-muted">Quando receber, confirme o valor para lançar no mês.</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {itens.map((e, k) => (
          <label key={e.id} className="flex items-center gap-2">
            <span className="font-semibold">{e.descricao}</span>
            <MoneyInput
              value={valores[k]}
              onChange={(nv) => setValores((v) => v.map((x, j) => (j === k ? nv : x)))}
              className="w-36"
              ariaLabel={`Valor recebido de ${e.descricao}`}
            />
          </label>
        ))}
        <Button
          variant="primary"
          disabled={busy}
          className="py-1.5 text-xs"
          onClick={() => onConfirmar(itens.map((e, k) => ({ descricao: e.descricao, valor: num(valores[k]) })).filter((e) => e.valor))}
        >
          Confirmar recebimento
        </Button>
      </div>
    </div>
  )
}

function Historico({ pontos, mes }: { pontos: PontoHistorico[]; mes: string }) {
  const max = Math.max(...pontos.flatMap((p) => [p.entradas, p.saidas]), 1)
  const h = (v: number) => Math.max(1.5, (v / max) * 100)
  return (
    <div className="mt-6 flex h-64 shrink-0 flex-col border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold text-muted">Mês a mês</span>
        <span className="flex gap-3 text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-good" /> Entradas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-seg-2" /> Saídas
          </span>
        </span>
      </div>
      <div className="relative flex flex-1 gap-1.5 sm:gap-3">
        {/* linha de base */}
        <div className="pointer-events-none absolute inset-x-0 bottom-8 h-px bg-line" aria-hidden />
        {pontos.map((p) => {
          const atual = p.mes === mes
          const futuro = p.mes > mes
          const saldo = p.saldo
          const topo = h(Math.max(p.entradas, p.saidas))
          return (
            <div
              key={p.mes}
              aria-current={atual ? 'date' : undefined}
              className={cx('flex flex-1 flex-col rounded-2xl px-1 pt-1 transition-colors', atual ? 'bg-primary-soft/70' : 'hover:bg-soft/70')}
              title={`${atual ? 'Mês atual · ' : futuro ? 'Previsão · ' : ''}Entradas ${brl(p.entradas)} · Saídas ${brl(p.saidas)} · Saldo ${brl(saldo)}`}
            >
              {/* área das barras: o saldo fica logo acima da barra mais alta */}
              <div className={cx('relative mt-6 flex flex-1 items-end justify-center gap-1', !atual && (futuro ? 'opacity-40' : 'opacity-70'))}>
                <span
                  className={cx(
                    'absolute inset-x-0 text-center whitespace-nowrap tabular-nums',
                    atual ? 'text-xs font-bold' : 'text-[10px] font-semibold',
                    saldo >= 0 ? 'text-good' : 'text-bad',
                  )}
                  style={{ bottom: `calc(${topo}% + 6px)` }}
                >
                  {saldo >= 0 ? '+' : '−'}
                  {Math.abs(Math.round(saldo)).toLocaleString('pt-BR')}
                </span>
                <div className="w-full max-w-6 rounded-t bg-good" style={{ height: `${h(p.entradas)}%` }} />
                <div className="w-full max-w-6 rounded-t bg-seg-2" style={{ height: `${h(p.saidas)}%` }} />
              </div>
              <div className={cx('flex h-8 items-center justify-center text-[11px] whitespace-nowrap', atual ? 'font-bold text-primary' : 'text-muted')}>
                {mesCurto(p.mes)}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Legend({
  label,
  valor,
  dot,
  extra,
  strong,
  tone,
}: {
  label: string
  valor: string
  dot?: string
  extra?: string
  strong?: boolean
  tone?: string
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        {dot && <span className="size-2 shrink-0 rounded-full" style={{ background: dot }} />}
        <span className={cx('truncate', strong && 'font-semibold text-ink')}>{label}</span>
      </div>
      <div className={cx('mt-0.5 text-sm font-bold whitespace-nowrap', tone)}>
        {valor}
        {extra && <span className="ml-1 text-xs font-medium text-faint">· {extra}</span>}
      </div>
    </div>
  )
}
