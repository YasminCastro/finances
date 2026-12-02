import { Store } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { estabelecimentosConhecidos } from '../lib/model'
import type { Model } from '../lib/model'
import { Field, inputCls } from './kit'

/** Tira acentos e maiúsculas: "Padaria São João" → "padaria sao joao". */
const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Começa com o texto vem primeiro; depois uma palavra que começa com ele; depois contém. */
function pontuar(nome: string, q: string) {
  const alvo = normalizar(nome)
  if (alvo.startsWith(q)) return 3
  if (alvo.split(/\s+/).some((p) => p.startsWith(q))) return 2
  return alvo.includes(q) ? 1 : 0
}

/** A lista só aparece depois de digitar essa quantidade de letras. */
const MIN_LETRAS = 3

/** Campo livre de estabelecimento: ao digitar, sugere os nomes já salvos nos lançamentos. */
export function EstabelecimentoInput({ model, value, onChange }: { model: Model; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const conhecidos = useMemo(() => estabelecimentosConhecidos(model), [model])

  const q = normalizar(value)
  const sugestoes = useMemo(() => {
    if (q.length < MIN_LETRAS) return []
    return conhecidos
      .map((nome, i) => ({ nome, i, p: pontuar(nome, q) }))
      .filter((x) => x.p > 0 && normalizar(x.nome) !== q)
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .slice(0, 8)
      .map((x) => x.nome)
  }, [conhecidos, q])

  const mostrar = open && sugestoes.length > 0
  const escolher = (nome: string) => {
    onChange(nome)
    setOpen(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) return setOpen(true)
      setAtivo((a) => Math.min(a + 1, sugestoes.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAtivo((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && mostrar && sugestoes[ativo]) {
      e.preventDefault() // escolhe a sugestão em vez de salvar o formulário
      escolher(sugestoes[ativo])
    } else if (e.key === 'Tab' && mostrar && q && sugestoes[ativo]) {
      onChange(sugestoes[ativo]) // completa e segue para o próximo campo
      setOpen(false)
    }
  }

  return (
    <Field label="Estabelecimento (opcional)">
      <Popover open={mostrar} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div className="relative">
            <Store className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              className={cn(inputCls, 'pl-9')}
              value={value}
              onChange={(e) => {
                onChange(e.target.value)
                setAtivo(0)
                setOpen(true)
              }}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
              placeholder="ex.: Uber, iFood, Mercado X"
              autoComplete="off"
              role="combobox"
              aria-expanded={mostrar}
              aria-autocomplete="list"
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) min-w-48 rounded-xl border-line p-1"
          align="start"
          onOpenAutoFocus={(e) => e.preventDefault()} // o foco fica no campo de texto
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <div role="listbox" className="max-h-64 overflow-y-auto">
            {sugestoes.map((nome, i) => (
              <button
                key={nome}
                type="button"
                role="option"
                aria-selected={i === ativo}
                // mousedown: escolhe antes do blur do campo fechar a lista
                onMouseDown={(e) => {
                  e.preventDefault()
                  escolher(nome)
                }}
                onMouseEnter={() => setAtivo(i)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-ink',
                  i === ativo && 'bg-soft',
                )}
              >
                <Store className="size-3.5 shrink-0 text-muted" />
                <span className="flex-1 truncate">{nome}</span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </Field>
  )
}
