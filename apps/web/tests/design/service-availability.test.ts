import { describe, expect, it } from 'vitest';
import { applyServiceCheck, type ServiceAvailability } from '../../../../packages/api/src/useServiceAvailability';

const initial: ServiceAvailability = { maintenance: null, stationOpened: false, result: 'pending', announcement: '' };
const status = { enabled: true, title: 'Pausa', message: 'Texto del panel', footerNote: '' };

describe('service availability', () => {
  it('leaves independent services accessible when no maintenance has been confirmed', () => {
    const failed = applyServiceCheck(initial, { state: 'unknown' }, false);
    expect(failed).toMatchObject({ maintenance: null, stationOpened: true, result: 'unknown' });
    const recovered = applyServiceCheck(failed, { state: 'disabled' }, false);
    expect(recovered.announcement).toBe('Volvimos a conectar con el servicio.');
  });

  it('keeps a confirmed maintenance gate through a failed check and updates administrator copy', () => {
    const first = applyServiceCheck(initial, { state: 'enabled', status }, false);
    expect(first.stationOpened).toBe(false);
    const failed = applyServiceCheck(first, { state: 'unknown' }, true);
    expect(failed).toMatchObject({ maintenance: status, result: 'unknown' });
    const edited = { ...status, message: 'Texto editado\n\nSegundo párrafo', footerNote: 'Gracias.' };
    const updated = applyServiceCheck(failed, { state: 'enabled', status: edited }, true);
    expect(updated).toMatchObject({ maintenance: edited, result: 'enabled' });
    expect(applyServiceCheck(updated, { state: 'disabled' }, false))
      .toMatchObject({ maintenance: null, announcement: 'Terminó el mantenimiento.' });
  });
});
