# Design of Close Call

**Core line:** Code decides, AI explains, you approve.

## The idea

The week is the picture. Each day is a column of money standing on a line that means ₹0. When a payment will fail, the column falls through that line and turns coral. Everything else on the page is quiet, so that one thing is what you see.

Most people open this on a phone, often worried and in a hurry. So every page answers first and explains after.

1. **Say it in one sentence.** "Laptop EMI will bounce on Wednesday" comes before any graph, menu or button.
2. **One main button on a screen.** On a phone it stays at the bottom, where the thumb is.
3. **Touch the graph to understand it.** Every day shows its own payments.
4. **Colour means something.** Blue is the app and its main button. Coral and red mean money is missing or a check refused something. Nothing is coloured to decorate.
5. **Be honest in the words.** Before approval a plan "would" work. After it, we say what the person still has to do. Demo mode and example numbers always say so.

## Colours

| Name | Light | Dark | Used for |
|---|---|---|---|
| `--blue` | `#0a46e4` | `#104bec` | The front page and the week card |
| `--col` | `#ffffff` | `#ffffff` | Columns above ₹0 |
| `--drop` | `#ff8a70` | `#ff8a70` | Columns below ₹0 |
| `--page` | `#eef1f7` | `#0a1126` | Page background |
| `--card` | `#ffffff` | `#131d3b` | Cards |
| `--sunk` | `#eef1f7` | `#1f2b52` | Inputs, quiet buttons, quotes |
| `--ink`, `--ink2` | `#0d1426`, `#4c566d` | `#f3f6ff`, `#aebbdd` | Text, and smaller text |
| `--btn` | `#0a46e4` | `#104bec` | The main button, the switch, bars |
| `--bad` | `#c2300f` | `#ff9a83` | Missing money, and refusals |

Each theme has **one blue**, for the front page, the week card, the buttons and the bars. The dark surfaces are the same blue with the light taken out, not grey, so both themes look like one product.

All text has a contrast of at least 4.5 to 1. No meaning is carried by colour alone: a missing amount also has a minus sign and the word "Short".

## Type

One typeface, **Archivo**, in two widths. Headlines are heavy and a little wide. Everything else is normal. It is stored in the project, so the site asks no other company for fonts. Amounts use digits of equal width, so they line up and do not shake while they count.

| Where | Size |
|---|---|
| Front page headline | up to 8.35% of the screen width |
| Headline of the week | 28 to 48 px, weight 800 |
| Page title | 30 px on a phone, 36 px on a computer |
| Card title | 20 px, weight 700 |
| Text | 16 px, never below 12 px |

We do not use small capital labels above titles, numbered sections, gradients, glass, glows, or a monospace font for anything except code.

## The graph

- The columns are drawn to scale. A very tall column is cut, and a slanted gap shows it.
- A dashed line shows where a column stood before you chose a fix.
- The column under the pointer springs up and its neighbours duck a little. It overshoots and then settles.
- A press plucks the column. Dragging a finger along the week works too. Tab moves from day to day on the keyboard, and Escape closes the card.

## The front page speaks to everybody

It shows no person, no date and no balance of anybody. The columns there carry words ("Clears", "Bounces") and names of payments that everybody knows. Riya's real amounts start on the dashboard, which says that it is a sample.

"Code decides, AI explains, you approve" is shown by doing it: three low blocks with a small graph, a short chat and a button. The graph only changes when the visitor presses the button.

## Spending bars

With limits, every bar shows how much of its own limit is used, so the limits of all rows stand on one straight line. What goes past the line is coral. A bar that would leave the row is cut, like a tall column.

## Movement

Things move because somebody did something. Nothing loops, except while we wait for an answer.

| What | How |
|---|---|
| Columns under the pointer | A real spring (pull 170, drag 11.5), worked out on every frame |
| Columns when a fix is chosen | `--spring`, 0.9 seconds, one day after the other |
| Amounts | Count to the new number in 0.62 seconds |
| Buttons | The hover colour rises as five columns in about 0.9 seconds. The first one is where the pointer came in, and the others follow from there. The hover colour always suits the words that are there, so the words never change colour. The button leans a few pixels to the pointer. A press squeezes it, and it springs back |
| Menu and lists | One highlight glides from row to row in about half a second. Its front edge runs ahead, so it stretches and then closes up. It keeps its speed when the pointer moves on, and never starts again from a standstill (`Hover.tsx`) |
| Everything else under a pointer | `--soft`, 0.7 to 1 second. Only presses, columns and switches bounce (`--spring`) |
| The three blocks on the front page | The colour of a block rises by a twentieth. Its words stay still |
| Spending bars | The row under the pointer stays, and the others fade back |
| Menu icons | Each does what it stands for: the lock opens, the tick is drawn, the columns rise |
| A payment under the pointer | Its day leans out in the graph and the other days fade back |
| Dark mode | The new colours rise across the page as five columns |
| Front page to dashboard | The blue page folds into the blue card in 0.66 seconds. The columns travel with it, and bounce one by one when they land. The logo does the same backwards |
| Front page to any other page | The blue sinks through the floor |
| Front page | The week sinks through the floor, day by day, as you scroll away |
| Scrolling | Lenis, only with a mouse. Phones keep their own scrolling |

Only `transform` and `opacity` move, apart from an opening list. With "reduce motion" switched on, everything changes at once and Lenis is not loaded.

## Layout

- **Phone (the main one):** one column, five tabs at the bottom, and the main button above them. Every control is at least 44 px tall.
- **Computer (1000 px and wider):** a menu on the left, the week and its fixes side by side, then payments and questions.
- Cards have 12 px corners, controls 8 px. Cards have no shadow and no border: the page behind them is enough.
- The blue card keeps its height when its words change, so nothing jumps under a finger.

## Words

Short sentences that Riya would understand. A button says what it does: "Approve this fix", "I've paused it", "Use my own statement". An error says what happened and what to do next.

Text from a bank file is never trusted. It is always shown as plain text, in quotes or a grey box, and never as HTML.
