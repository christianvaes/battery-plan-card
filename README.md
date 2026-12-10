# <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/logo.svg" alt="" width="40" align="top"> Battery plan card

[![Release](https://img.shields.io/github/v/release/christianvaes/battery-plan-card)](https://github.com/christianvaes/battery-plan-card/releases)
[![Marketplace](https://img.shields.io/badge/Marketplace-custom-41BDF5)](https://www.home-assistant.io/integrations/marketplace/)
[![CI](https://github.com/christianvaes/battery-plan-card/actions/workflows/ci.yaml/badge.svg)](https://github.com/christianvaes/battery-plan-card/actions/workflows/ci.yaml)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.11%2B-18BCF2)](https://www.home-assistant.io)
[![Maintained](https://img.shields.io/badge/Maintained-yes-brightgreen)](https://github.com/christianvaes/battery-plan-card/commits/main)
[![Donate](https://img.shields.io/badge/Donate-PayPal-00457C)](https://www.paypal.com/donate/?business=FAQ9J5JDQY7NW&no_recurring=1&currency_code=EUR)

A card for the Home Assistant battery automation
[`accu_dagplan_en_bijplan`](https://github.com/christianvaes/home-assistant/blob/main/automations/accu_dagplan_en_bijplan.yaml).
It shows the plan of that automation: per quarter hour
whether your Zendure battery charges from the grid, supplies the house, saves its charge or fills up
on sun, with the price, the solar forecast and the expected charge.

The card only draws what the automation writes. Install the automation first, without it the card
only shows a message. In Dutch the card is called "Batterijplan".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-dark.png">
  <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-light.png" alt="Battery plan card">
</picture>

Features:

- **Price chart** with a bar per quarter hour in the colour of what the battery does, and per day the
  charge limit: the price of the most expensive quarter it charges from the grid.
- **Sun chart** with the solar power the plan counts on and the range of the Solcast forecast, and a
  **charge chart** with the expected charge, and a dot with the charge it reaches at the top of each
  charge moment, blue from the grid or yellow from the sun. The charge of now comes from the battery itself.
- **What is coming in one line**, for example "charges tomorrow 03:00–06:00 to 48 % · full 12:30 · empty 21:45".
  It also says when the Zendure package will not charge from the grid because the price spread is too low, and
  that the plan for tomorrow follows after 13:00.
- **Why it saves or sends sun to the grid:** for a quarter in which the battery keeps its charge, the
  card shows the more expensive block it keeps it for. For a quarter in which solar goes to the grid,
  it shows when the battery fills up on sun later that day.
- Follows the theme of Home Assistant, light and dark, in English and Dutch, with a visual editor.

## Before you start

You need:

- A Zendure battery with the [Zendure zenSDK package](https://github.com/Gielz1986/Zendure-HA-zenSDK) by Gielz1986.
- The automation [`accu_dagplan_en_bijplan.yaml`](https://github.com/christianvaes/home-assistant/blob/main/automations/accu_dagplan_en_bijplan.yaml),
  version 20261204 or later.
- [Nordpool](https://github.com/custom-components/nordpool/) with prices per quarter hour.
- [Solcast](https://github.com/BJReplay/ha-solcast-solar), optional.
- Home Assistant 2026.11.0 or newer. On older versions, use HACS.

## Installation and setup

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=christianvaes&repository=battery-plan-card&category=plugin)

1. Open the repository in the Marketplace with the button, or add it under *Settings → Marketplace*
   with *Add from link* and `christianvaes/battery-plan-card`. Choose *Install* and reload the browser.
2. Create a text helper under *Settings → Devices & services → Helpers → Create helper → Text*.
   Name it **Accu verwachting** and set the maximum length to **255**. The name is Dutch, like the
   automation. It gives the entity `input_text.accu_verwachting`.
3. Paste the automation, version 20261204 or later. Within 15 minutes the helper holds a plan.
4. Add the card to a dashboard. It has a visual editor. The shortest YAML:

```yaml
type: custom:battery-plan-card
```

The card finds the helper, the price sensor, Solcast and the battery charge by itself. The same card
with every option, filled in with the entity names the automation uses:

```yaml
type: custom:battery-plan-card
title: Battery plan
helper: input_text.accu_verwachting
battery_soc: sensor.zendure_2400_ac_laadpercentage
solar_today: sensor.solcast_pv_forecast_forecast_today
solar_tomorrow: sensor.solcast_pv_forecast_forecast_tomorrow
# hours: 12          # only the first 12 hours, leave out to show all
grid_options:
  columns: full
```

## Options

All optional.

| option | default | what it does |
|---|---|---|
| `title` | none | the title of the card. A new card gets Battery plan or Batterijplan, clear it for none |
| `helper` | `input_text.accu_verwachting` | another text helper, if you renamed it |
| `battery_soc` | `sensor.zendure_2400_ac_laadpercentage` | the battery charge sensor, for the charge of now |
| `solar_today` | found by itself | the Solcast forecast sensor for today |
| `solar_tomorrow` | found by itself | the Solcast forecast sensor for tomorrow |
| `hours` | all | show only the first hours, for example `12` |

## Reading the card

| colour | state | what the battery does |
|---|---|---|
| blue | Charging from the grid | charges in one of the cheapest quarters |
| green | Supplying the house | covers the house |
| grey | Saving | keeps its charge for a more expensive quarter, the house runs on the grid or the sun |
| yellow | Charging on sun | fills up with solar surplus |
| orange | Sun to the grid | lets solar go to the grid and fills up in cheaper sunny quarters later |
| red | Battery empty | is empty, the house buys from the grid |
| purple | Device on | does not discharge while an excluded appliance runs |

- The dashed horizontal line in the price chart is the charge limit of that day. The dashed vertical
  line is midnight.
- The sun line is the solar power the plan counts on. The automation takes a share of the Solcast
  estimate, `zon_zekerheid`, 80 % by default. The chart says so in its corner. Above the charts the line shows both,
  for example "sun 1.0 kW (Solcast 1.2)".
- The light band around the sun line is the range of the forecast, from the low to the high estimate
  of Solcast.
- A dot on the charge line marks how full the battery gets at the top of each charge moment, blue
  when it comes from the grid, yellow when it comes from the sun. Rises of less than 5 points get no dot.
- "Full" is the maximum charge set in the zenSDK package, also when that is below 100 %.
- Point at or drag over the charts to see a quarter. With a mouse it goes back to now when you leave
  the charts. On a phone, tap the line above the charts or wait 8 seconds.
- States that do not occur in the plan are dimmed in the legend. "Device on" only appears when an
  excluded appliance is running.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-phone-dark.png">
  <img src="https://raw.githubusercontent.com/christianvaes/battery-plan-card/main/images/card-phone.png" alt="Battery plan card on a phone" width="390">
</picture>

## Good to know

- The plan is an expectation. The first quarter is what the battery does now. The automation writes
  the plan every quarter hour and makes a new plan every hour. The card shows the time of the last
  update next to the title.
- In the evening the expected charge drops a bit slower than in reality. The automation counts with
  the fixed house consumption you set in it, while a house often uses more in the evening.

## Troubleshooting

| message | what to do |
|---|---|
| Create the text helper Accu verwachting | create the helper, see step 2 of the installation |
| Set the maximum length of … to 255 | edit the helper and set its maximum length to 255 |
| Waiting for the automation | wait up to 15 minutes, the automation writes the plan every quarter |
| Still no plan in … | check the traces of the automation, and whether Nordpool gives prices per quarter hour |
| Price sensor … not found | the price sensor named in the plan is missing, check the Nordpool and zenSDK entities |
| The plan in … has a format this card cannot read | update the card in the Marketplace and paste the latest version of the automation |
| "Outdated" next to the time | the plan is 30 minutes old or more, the automation did not run, check its traces |

## Removing the card

Remove the card from your dashboards and uninstall it in the Marketplace. Delete the text helper
**Accu verwachting** as well: without it the automation skips the plan for the card and changes
nothing else.

## Support the project

If this card is useful to you:

- **Star this repository** on GitHub
- [Buy me a coffee](https://www.paypal.com/donate/?business=FAQ9J5JDQY7NW&no_recurring=1&currency_code=EUR)

## License

Apache-2.0
