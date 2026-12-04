import { t } from './i18n.js';

// Throws on a config the card cannot use. Home Assistant then shows an error card.
export function checkConfig(config) {
  const hours = config?.hours;
  if (hours !== undefined && hours !== null && hours !== '' && !(Number(hours) > 0)) throw new Error('hours must be a positive number');
}

// The title in the header, as in the cards of Home Assistant itself: no title option gives the
// default title, an empty title gives none.
export function cardTitle(config, lang) {
  if (!config || !('title' in config)) return t(lang, 'title');
  return config.title ?? '';
}

// The built-in form editor of Home Assistant (getConfigForm). Every option is optional.
export function configForm(lang) {
  return {
    schema: [
      { name: 'title', selector: { text: {} } },
      { name: 'hours', selector: { number: { min: 1, max: 48, mode: 'box', unit_of_measurement: 'h' } } },
      {
        type: 'expandable',
        name: 'entities',
        flatten: true,
        title: t(lang, 'cfg_entities'),
        schema: [
          { name: 'helper', selector: { entity: { domain: 'input_text' } } },
          { name: 'battery_soc', selector: { entity: { domain: 'sensor' } } },
          { name: 'solar_today', selector: { entity: { domain: 'sensor' } } },
          { name: 'solar_tomorrow', selector: { entity: { domain: 'sensor' } } },
        ],
      },
    ],
    computeLabel: (schema) => t(lang, `cfg_${schema.name}`),
    assertConfig: checkConfig,
  };
}
