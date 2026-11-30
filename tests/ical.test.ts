import { describe, it, expect } from "vitest"
import { gerarIcs, lerIcs } from "../app/lib/ical"
import { urlGoogleValida } from "../app/lib/calendarioServidor"

const ICS = (eventos: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${eventos}END:VCALENDAR\r\n`
const ev = (linhas: string[]) => `BEGIN:VEVENT\r\n${linhas.join("\r\n")}\r\nEND:VEVENT\r\n`

describe("iCal", () => {
  it("gera a agenda ENYLA com eventos de dia inteiro e texto escapado", () => {
    const t = gerarIcs([{ id: "entrega-1", data: "2026-12-04", tipo: "entrega", titulo: "Entrega · Ana, Bia; Cia", valor: 1234.5, atrasado: true }], { nome: "ENYLA", agora: new Date("2026-11-30T10:00:00Z") })
    expect(t).toContain("DTSTART;VALUE=DATE:20261204")
    expect(t).toContain("DTEND;VALUE=DATE:20261205")
    expect(t).toContain(String.raw`SUMMARY:ATRASADO · Entrega · Ana\, Bia\; Cia · R$`)
    expect(t).toContain(String.raw`1.234\,50`)
    expect(t.split("\r\n").every(l => Buffer.byteLength(l) <= 75)).toBe(true)
  })
  it("lê compromisso com hora em UTC, com fuso e de dia inteiro", () => {
    const t = ICS(ev(["UID:a", "DTSTART:20261202T170000Z", "SUMMARY:Reunião Jerograf", "LOCATION:Barueri"])
      + ev(["UID:b", "DTSTART;TZID=America/Sao_Paulo:20261203T093000", "SUMMARY:Visita"])
      + ev(["UID:c", "DTSTART;VALUE=DATE:20261205", "SUMMARY:Feriado da firma"]))
    const r = lerIcs(t, "2026-12-01", "2026-12-31")
    expect(r.map(e => [e.data, e.hora, e.titulo])).toEqual([["2026-12-02", "14:00", "Reunião Jerograf"], ["2026-12-03", "09:30", "Visita"], ["2026-12-05", undefined, "Feriado da firma"]])
    expect(r[0].detalhe).toBe("Barueri")
  })
  it("repete toda semana nos dias certos, respeita exceção e ocorrência alterada", () => {
    const t = ICS(ev(["UID:r", "DTSTART;TZID=America/Sao_Paulo:20261130T080000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5", "EXDATE;TZID=America/Sao_Paulo:20261207T080000", "SUMMARY:Reunião"])
      + ev(["UID:r", "RECURRENCE-ID;TZID=America/Sao_Paulo:20261209T080000", "DTSTART;TZID=America/Sao_Paulo:20261210T100000", "SUMMARY:Reunião (mudou)"]))
    const r = lerIcs(t, "2026-11-01", "2026-12-31")
    // COUNT=5 conta antes das exceções: 30/11, 2/12, 7/12 (tirada), 9/12 (mudou para 10/12), 14/12
    expect(r.map(e => e.data)).toEqual(["2026-11-30", "2026-12-02", "2026-12-10", "2026-12-14"])
  })
  it("repete todo mês até a data final e ignora cancelado", () => {
    const t = ICS(ev(["UID:m", "DTSTART;VALUE=DATE:20261010", "RRULE:FREQ=MONTHLY;UNTIL=20270110", "SUMMARY:Aluguel"]) + ev(["UID:x", "DTSTART;VALUE=DATE:20261201", "STATUS:CANCELLED", "SUMMARY:Nada"]))
    expect(lerIcs(t, "2026-11-01", "2027-03-01").map(e => e.data)).toEqual(["2026-11-10", "2026-12-10", "2027-01-10"])
  })
  it("só aceita o endereço iCal do Google", () => {
    expect(urlGoogleValida("https://calendar.google.com/calendar/ical/felipe%40gmail.com/private-0123abcd/basic.ics")).toBe(true)
    expect(urlGoogleValida("https://evil.com/calendar/ical/x/private-1/basic.ics")).toBe(false)
    expect(urlGoogleValida("http://calendar.google.com/calendar/ical/x/private-1/basic.ics")).toBe(false)
  })
})
