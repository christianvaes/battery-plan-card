# <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/logo.svg" alt="" width="40" align="top"> Battery plan card

A card for the Home Assistant battery automation
[`accu_dagplan_en_bijplan`](https://github.com/christianvaes/home-assistant/blob/main/automations/accu_dagplan_en_bijplan.yaml)
(repository `christianvaes/home-assistant`). It shows the plan of that automation: per quarter hour
whether your Zendure battery charges from the grid, supplies the house, saves its charge or fills up
on sun, with the price, the solar forecast and the expected charge.

The card only draws what the automation writes. Install the automation first, without it the card
only shows a message. In Dutch the card is called "Accuplan".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-dark.png">
  <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-light.png" alt="Battery plan card">
</picture>

## What it shows

- **Price chart:** the purchase price per quarter hour. Each bar has the colour of what the battery
  does in that quarter. The dashed line is the charge limit of that day.
- **Sun chart:** the Solcast forecast in kW, with a band from the low to the high estimate.
- **Charge chart:** the expected charge of the battery in percent.
- **The line above the charts:** what the battery does now and until when, with the price, the sun
  and the charge.

| colour | state | what the battery does |
|---|---|---|
| blue | Charging from the grid | charges in one of the cheapest quarters |
| green | Supplying the house | covers the house |
| grey | Saving | keeps its charge for a more expensive quarter, the house runs on the grid or the sun |
| yellow | Charging on sun | fills up with solar surplus |
| orange | Sun to the grid | lets solar go to the grid and fills up in cheaper sunny quarters later |
| red | Battery empty | is empty, the house buys from the grid |
| purple | Device on | does not discharge while an excluded appliance runs |

## Requires

- A Zendure battery with the [Zendure zenSDK package](https://github.com/Gielz1986/Zendure-HA-zenSDK) by Gielz1986.
- The automation [`accu_dagplan_en_bijplan.yaml`](https://github.com/christianvaes/home-assistant/blob/main/automations/accu_dagplan_en_bijplan.yaml)
  from `christianvaes/home-assistant`, version 20261204 or later.
- [Nordpool](https://github.com/custom-components/nordpool/) with prices per quarter hour.
- [Solcast](https://github.com/BJReplay/ha-solcast-solar), optional.

The card does not calculate anything itself. The automation writes its plan into a text helper
after it sets the mode, and the card draws that plan. The first quarter is what the battery does
now. The rest is what the automation expects with the plan of now, which it revises every hour.

## Install

1. In Home Assistant go to **Settings** > **Marketplace**, select **Add from link** and enter
   `christianvaes/battery-plan-card`. The Marketplace asks you to connect GitHub first if you have
   not done so. On Home Assistant 2026.10 or older, add it in HACS as a custom repository of type
   Dashboard instead.
2. Install the card and reload the browser.
3. Create a text helper under **Settings** > **Devices & services** > **Helpers** > **Create helper** >
   **Text**. Name it **Accu verwachting** and set the maximum length to 255. The name is Dutch, like
   the automation. It gives the entity `input_text.accu_verwachting`.
4. Paste the automation, version 20261204 or later. Within 15 minutes the helper holds a plan.
5. Add the card to a dashboard. It has a visual editor. In YAML:

```yaml
type: custom:battery-plan-card
```

## Options

All optional. The card finds the helper, the price sensor and Solcast by itself.

| option | default | what it does |
|---|---|---|
| `title` | Battery plan / Accuplan | the title of the card |
| `helper` | `input_text.accu_verwachting` | another text helper, if you renamed it |
| `hours` | all | show only the first hours, for example `12` |
| `battery_soc` | `sensor.zendure_2400_ac_laadpercentage` | the battery charge sensor, for the charge of now |
| `solar_today` | found by itself | Solcast sensor with today's `detailedForecast` |
| `solar_tomorrow` | found by itself | Solcast sensor with tomorrow's `detailedForecast` |

## Messages

| message | what to do |
|---|---|
| Create the text helper Accu verwachting | create the helper, see Install step 3 |
| Set the maximum length of … to 255 | edit the helper and set its maximum length to 255 |
| Waiting for the automation | wait up to 15 minutes, the automation writes the plan every quarter |
| Still no plan in … | check the traces of the automation, and whether Nordpool gives prices per quarter hour |
| Price sensor … not found | the price sensor named in the plan is missing, check the Nordpool and zenSDK entities |
| "Outdated" next to the time | the plan is 30 minutes old or more, the automation did not run, check its traces |

## Reading the card

- Tap or drag over the charts to see a quarter. Tap the line above the charts, or wait 8 seconds,
  to go back to now.
- The charge of now comes from the battery itself. The charge after that is what the plan expects.
- The dashed line in the price chart is the charge limit. It is the price of the most expensive
  quarter in which it charges from the grid that day.
- States that do not occur in the plan are dimmed in the legend. "Device on" only appears when an
  excluded appliance is running.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-phone-dark.png">
  <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-phone.png" alt="Battery plan card on a phone" width="390">
</picture>

## For changes to the automation

Whoever changes a mode rule in the automation also changes the `verwachting` loop. The states and
their order (`laden, levert, spaart, zon, zon_net, apparaat, leeg`) are the same in the automation
and in [`src/plan.js`](https://github.com/christianvaes/battery-plan-card/blob/main/src/plan.js).

## Size

`battery-plan-card.js` is about 175 kB, 63 kB gzipped. Most of it is [Chart.js](https://www.chartjs.org/).

## Development

```bash
npm install
npm test
npm run build
python3 -m http.server 8765
```

Then open `http://localhost:8765/dev/` for the card with sample plans.

## License

Apache-2.0
