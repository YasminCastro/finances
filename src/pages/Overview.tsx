import { CartoesCard } from '../components/cards/CartoesCard'
import { CategoriasCard } from '../components/cards/CategoriasCard'
import { ContasCard } from '../components/cards/ContasCard'
import { InvestimentosCard } from '../components/cards/InvestimentosCard'
import { ParcelasCard } from '../components/cards/ParcelasCard'
import { ReceberCard } from '../components/cards/ReceberCard'
import { SaldoCard } from '../components/cards/SaldoCard'
import { addMeses, categoriasDoMes, contasDoMes, resumoMes, sobraDoMesAnterior, sobrasTrazidas } from '../lib/finance'
import type { Model } from '../lib/model'
import type { Finance } from '../lib/store'

export function Overview({ model, mes, finance }: { model: Model; mes: string; finance: Finance }) {
  const r = resumoMes(model, mes)
  const contas = contasDoMes(model, mes)
  const { actions, busy } = finance
  // 4 meses para trás, o mês e 1 para frente
  const historico = [-4, -3, -2, -1, 0, 1].map((k) => {
    const m = addMeses(mes, k)
    const x = k === 0 ? r : resumoMes(model, m)
    return { mes: m, entradas: x.entradas, saidas: x.saidas, saldo: x.saldo }
  })
  const sobraAnterior = { disponivel: sobraDoMesAnterior(model, mes), trazida: sobrasTrazidas(model, mes)[0] ?? null }
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
      <SaldoCard r={r} mes={mes} historico={historico} busy={busy} sobraAnterior={sobraAnterior}
        onLancarEntradas={(itens) => actions.lancarEntradas(mes, itens)}
        onTrazerSobra={(valor, atual) => actions.trazerSobra(mes, valor, atual)}
      />
      <ContasCard contas={contas} busy={busy} onToggle={actions.togglePago} />
      <CartoesCard model={model} mes={mes} />
      <CategoriasCard cats={categoriasDoMes(model, mes)} />
      <ReceberCard model={model} mes={mes} busy={busy} onToggle={actions.toggleRecebido} />
      <ParcelasCard model={model} mes={mes} itens={r.itens} />
      <InvestimentosCard model={model} mes={mes} />
    </div>
  )
}
