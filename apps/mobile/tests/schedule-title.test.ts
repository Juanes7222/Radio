import { describe, expect, it } from 'vitest';
import { formatScheduleTitle } from '../lib/formatMedia';

describe('schedule display titles', () => {
  it.each([
    ['UN MENSAJE A LA CONCIENCIA', 'Un mensaje a la conciencia'],
    ['REV JAVIER CARRASCAL', 'Rev. Javier Carrascal'],
    ['REV JOSE SOTO', 'Rev. José Soto'],
    ['LECTURA BÍBLICA', 'Lectura bíblica'],
    ['NOTICIAS DE ISRAEL', 'Noticias de Israel'],
    ['PARA TI MUJER - MARIA MIRANDA', 'Para ti mujer - María Miranda'],
    ['  ¿DÓNDE ESTÁ LA FE?  ', '¿Dónde está la fe?'],
    ['Reflexiones con Radio FM', 'Reflexiones con Radio FM'],
  ])('formats %s as %s', (title, expected) => {
    expect(formatScheduleTitle(title)).toBe(expected);
  });
});
