// @ts-check

/**
 * Builds the real payloads for the two public write surfaces.
 *
 * @param {string} marker
 * @param {string} categoria
 * @param {string} policyVersion
 */
export function buildWritePayload(marker, categoria, policyVersion) {
  const consent = { consent: true, adult: true, policyVersion };
  return {
    prayer: {
      name: `K6 ${marker}`,
      request: `Prueba de carga ${marker} para medir capacidad`,
      ...consent,
      sensitiveConsent: false,
    },
    feedback: {
      categoria,
      mensaje: `Prueba de carga ${marker}`,
      ...consent,
    },
  };
}

/**
 * Payload that the prayer validator must reject.
 *
 * @param {string} marker
 * @param {string} policyVersion
 */
export function invalidPrayerPayload(marker, policyVersion) {
  return { name: `K6 ${marker}`, consent: true, adult: true, policyVersion, sensitiveConsent: false };
}
