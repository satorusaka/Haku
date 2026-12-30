/** Browsers share their location only with HTTPS pages, and Haku can run over plain HTTP. */
export const canLocate = () => window.isSecureContext && "geolocation" in navigator
