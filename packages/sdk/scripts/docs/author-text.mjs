/** A doc comment for authors: without the issue and decision numbers that only mean something inside Haku. */
export const authorText = text => text.replace(/\s*\((?:(?:HAK|ADR|P-HAK)-\d+|(?:[A-Z][\w ]* )?docs? \d+)(?:[^()]*)\)/g, '')
  .replace(/(\([^()]*?),\s*(?:HAK|ADR)-\d+\)/g, '$1)')
