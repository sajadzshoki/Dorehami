/**
 * Client-side wall clock → instant for the organizer form.
 *
 * The server owns the authoritative conversion (and its tests); this copy exists
 * because the form must send an instant with an explicit offset, and the browser's
 * local zone is not necessarily the event's zone. Same rules as the server: a
 * spring-forward gap shifts forward, a fold resolves to the earlier instant.
 */
const DAY_MS = 24 * 60 * 60 * 1000

function parts(instant: number, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const values = formatter.formatToParts(new Date(instant))
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(values.find((part) => part.type === type)?.value ?? 0)
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  }
}

function wallMs(instant: number, timeZone: string): number {
  const value = parts(instant, timeZone)
  return Date.UTC(value.year, value.month - 1, value.day, value.hour, value.minute, value.second)
}

function offsetAt(instant: number, timeZone: string): number {
  return wallMs(instant, timeZone) - instant
}

/** `YYYY-MM-DDTHH:mm` entered in `timeZone` → ISO instant with `Z`. */
export function wallClockToIso(local: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local)
  if (!match) return null
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]))
  const before = offsetAt(target - DAY_MS, timeZone)
  const after = offsetAt(target + DAY_MS, timeZone)
  const candidates = [target - before, target - after].filter((candidate) => wallMs(candidate, timeZone) === target)
  const chosen = candidates.length > 0 ? Math.min(...candidates) : target - before
  return new Date(chosen).toISOString()
}

/** ISO instant → the value an `<input type="datetime-local">` expects, in `timeZone`. */
export function isoToWallClock(iso: string, timeZone: string): string {
  const value = parts(new Date(iso).getTime(), timeZone)
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${value.year}-${pad(value.month)}-${pad(value.day)}T${pad(value.hour)}:${pad(value.minute)}`
}

export function isValidIanaZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date())
    return true
  } catch {
    return false
  }
}
