import { describe, expect, it } from 'vitest'
import { formatVideoTime, parseVideoTime } from '../components/videoTime'
import { markersValid } from '../components/videoMarkers'

describe('Tiempos del editor', () => {
  it.each([[0, '00:00:00'], [90, '00:01:30'], [1129, '00:18:49'], [3600, '01:00:00'], [360000, '100:00:00']] as const)(
    'conserva segundos al convertir %s', (seconds, text) => {
      expect(formatVideoTime(seconds)).toBe(text)
      expect(parseVideoTime(text)).toBe(seconds)
    })
  it.each(['00:60:00', '00:00:60', '-1:00:00', '1:00', '12', 'aa:bb:cc', '99999999:00:00'])(
    'rechaza el formato inválido %s', text => expect(Number.isNaN(parseVideoTime(text))).toBe(true))
  it('representa segmentos vacíos con null y conserva precisión entera', () => {
    expect(formatVideoTime(null)).toBe('')
    expect(parseVideoTime('')).toBeNull()
    expect(formatVideoTime(1.9)).toBe('00:00:01')
  })
  it.each([
    { introStart: 0, introEnd: null }, { introStart: 10, introEnd: 5 },
    { creditsStart: 0, creditsEnd: 121 }, { creditsStart: 5, creditsEnd: 10, introStart: 0, introEnd: 8 },
    { introStart: NaN, introEnd: 5 },
  ])('mantiene las reglas del contrato: %j', markers => {
    expect(markersValid({ title: 'Episode', description: '', episodeNumber: 1, duration: 120, ...markers })).toBe(false)
  })
})
