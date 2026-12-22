// The Home Assistant extension passes the built-in connection's own tests (HAK-568), but where they say it differs.
process.env.HAKU_TEST_HOME_ASSISTANT = 'extension'
for (const name of ['climate', 'commands', 'covers', 'fans', 'groups', 'icons', 'lights', 'media-calendar', 'parts', 'sensors', 'settings', 'startup', 'weather']) {
  await import(`./v1-home-assistant-${name}.test.mjs`)
}
