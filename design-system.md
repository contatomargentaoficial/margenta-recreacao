# Sistema de Design - Margenta Recreação 🎨

## Visão Geral
Sistema de design moderno, acessível e vibrante para o app de escalação de recreadores da Margenta. Transmite **confiança, alegria e profissionalismo** — diversão com organização séria.

---

## 1. Paleta de Cores

### Cores Primárias (Confiança & Operação)
* `primary-50` (`#eef2ff`): Fundos sutis, hover states
* `primary-100` (`#e0e7ff`): Fundos leves, badges
* `primary-500` (`#6366f1`): Primária principal, botões, links
* `primary-600` (`#4f46e5`): **Primária forte**, headers, CTAs principais (WCAG AA pass)
* `primary-700` (`#4338ca`): Hover ativo
* `primary-900` (`#312e81`): Texto em fundos claros

### Cores de Status (Semáforo Operacional)
* **Aberto / Pendente:** Vermelho/Rosa suave (`rose-100` / `rose-800` / `#ffe4e6` - `#9f1239`)
* **Parcial / Alerta:** Amarelo/Lamber suave (`amber-100` / `amber-800` / `#fef3c7` - `#92400e`)
* **Confirmado / Preenchido:** Verde esmeralda (`emerald-100` / `emerald-800` / `#d1fae5` - `#065f46`)

---

## 2. Tipografia
* **Fonte principal:** Inter (Google Fonts)
* **Escala:**
  * `h1`: 32px / Bold / `tracking-tight text-gray-900`
  * `h2`: 24px / Bold / `text-gray-900`
  * `h3`: 18px / SemiBold / `text-gray-900`
  * `body`: 16px / Regular / `text-gray-700`
  * `small`: 14px / Medium / `text-gray-500`
  * `caption`: 12px / Medium / `text-gray-400`

---

## 3. Componentes de UI (`components/ui/`)
* **Button:** Variantes `primary`, `secondary`, `success`, `danger`, `outline`, `ghost`. Tamanhos `sm`, `md`, `lg`. Estados de hover (`-translate-y-0.5`, shadow) e loading spinner.
* **Card:** `Card`, `CardHeader`, `CardContent`, `CardFooter`. Bordas arredondadas (`rounded-2xl`), sombras suaves (`shadow-sm`), bordas sutis (`border border-gray-100`).
* **Input:** `Input` com label integrado, animação de foco (`focus:ring-2 focus:ring-indigo-100`), estados de erro em vermelho suave.
