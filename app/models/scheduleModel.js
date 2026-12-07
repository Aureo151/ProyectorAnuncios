const ScheduleModel = (() => {
    'use strict';

    const storageKey = 'iasd_schedule';
    const monthNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const dayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const dateFormat = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const dateShortFormat = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const guatemalaDate = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Guatemala' });
    const dayMs = 24 * 60 * 60 * 1000;

    function normalize(value) {
        return String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function assignment(value) {
        const text = String(value ?? '').trim();
        return /^[.…\s-]*$/.test(text) ? '' : text;
    }

    function label(value) {
        return value === value.toUpperCase()
            ? value.toLocaleLowerCase('es').replace(/^./u, first => first.toLocaleUpperCase('es'))
            : value;
    }

    function makeDate(year, month, day) {
        const date = new Date(Date.UTC(year, month, day));
        return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date : null;
    }

    function iso(date) {
        return date.toISOString().slice(0, 10);
    }

    function weekEnd(date) {
        return iso(new Date(date.getTime() + (6 - date.getUTCDay()) * dayMs));
    }

    function parseDate(value, weekday, year, month, previousDate, date1904) {
        const text = String(value ?? '').trim();
        const ymd = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (ymd) return makeDate(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
        const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (dmy) return makeDate(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
        if (typeof value === 'number' && value > 31) {
            const parsed = XLSX.SSF.parse_date_code(value, { date1904 });
            return parsed ? makeDate(parsed.y, parsed.m - 1, parsed.d) : null;
        }
        if (month === -1 || !year || !/^\d{1,2}$/.test(text) || weekday === -1) return null;

        // A month heading may start with the Sunday and Wednesday of the previous month.
        for (const offset of [0, -1, 1]) {
            const base = new Date(Date.UTC(year, month + offset, 1));
            const candidate = makeDate(base.getUTCFullYear(), base.getUTCMonth(), Number(text));
            if (candidate && candidate.getUTCDay() === weekday && (!previousDate || candidate >= previousDate)) return candidate;
        }
        return null;
    }

    function readSheet(sheet, filename, date1904, weeks) {
        if (!sheet['!ref']) return;
        const range = XLSX.utils.decode_range(sheet['!ref']);
        range.s = { r: 0, c: 0 };
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, range, defval: '', blankrows: true });
        const headerIndex = rows.findIndex(row => row.some(value => normalize(value) === 'fecha')
            && row.some(value => /^predicador(?:es)?$|^predicacion$/.test(normalize(value))));
        if (headerIndex < 0) return;

        const headers = rows[headerIndex].map(value => String(value).trim());
        const dateColumn = headers.findIndex(value => normalize(value) === 'fecha');
        const preacherColumn = headers.findIndex(value => /^predicador(?:es)?$|^predicacion$/.test(normalize(value)));
        const dayColumn = headers.findIndex(value => normalize(value) === 'dia');
        const roles = headers.map((name, column) => ({ name: label(name), column }))
            .filter(({ name, column }) => name && ![dateColumn, dayColumn, preacherColumn].includes(column));
        const roleColumns = new Set(roles.map(role => role.column));
        const spans = (sheet['!merges'] || []).filter(({ s, e }) => s.c === e.c && s.r > headerIndex && roleColumns.has(s.c));
        const yearText = [filename, ...rows.slice(0, headerIndex).flat()].join(' ');
        let year = Number(yearText.match(/\b(20\d{2})\b/)?.[1]);
        let month = -1;
        let previousDate = null;

        for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex++) {
            const row = rows[rowIndex];
            const heading = normalize(row[dateColumn]);
            const headingMatch = heading.match(/^([a-z]+)(?:\s+(?:de\s+)?(20\d{2}))?$/);
            const headingMonth = monthNames.indexOf(headingMatch?.[1]);
            if (headingMonth !== -1) {
                year = Number(headingMatch[2]) || (month > headingMonth ? year + 1 : year);
                month = headingMonth;
                continue;
            }
            const weekday = dayNames.findIndex(day => normalize(day) === normalize(row[dayColumn]));
            const date = parseDate(row[dateColumn], weekday, year, month, previousDate, date1904);
            if (!date) continue;
            previousDate = date;

            const saturday = weekEnd(date);
            if (!weeks.has(saturday)) weeks.set(saturday, { saturday, services: new Map(), duties: new Map() });
            const week = weeks.get(saturday);
            const preacher = assignment(row[preacherColumn]);
            const dateKey = iso(date);
            if (!week.services.has(dateKey) || preacher) week.services.set(dateKey, { date: dateKey, preacher });

            for (const { name, column } of roles) {
                const span = spans.find(({ s, e }) => s.c === column && s.r <= rowIndex && rowIndex <= e.r);
                const value = assignment(rows[span?.s.r ?? rowIndex][column]);
                const key = normalize(name);
                if (!week.duties.has(key)) week.duties.set(key, { label: name, values: new Set() });
                if (value) week.duties.get(key).values.add(value);
            }
        }
    }

    async function readExcel(file) {
        if (!/\.xlsx$/i.test(file.name)) throw new Error('Selecciona un archivo de Excel con extensión .xlsx.');
        let workbook;
        try {
            workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        } catch {
            throw new Error('No se pudo abrir el Excel. Comprueba que el archivo sea un .xlsx válido.');
        }
        const weeks = new Map();
        for (const name of workbook.SheetNames) {
            readSheet(workbook.Sheets[name], file.name, workbook.Workbook?.WBProps?.date1904, weeks);
        }
        if (!weeks.size) {
            throw new Error('No se encontraron semanas. Usa columnas Fecha y Predicador. Si usas días sueltos, incluye Día, los encabezados de mes y el año.');
        }
        return {
            filename: file.name,
            weeks: [...weeks.values()].sort((a, b) => a.saturday.localeCompare(b.saturday)).map(week => ({
                saturday: week.saturday,
                services: [...week.services.values()].sort((a, b) => a.date.localeCompare(b.date)),
                duties: [...week.duties.values()].map(({ label, values }) => ({ label, value: [...values].join(' / ') }))
            }))
        };
    }

    function load() {
        try {
            const value = JSON.parse(localStorage.getItem(storageKey));
            return value?.weeks?.length ? value : null;
        } catch {
            return null;
        }
    }

    function save(schedule) {
        try {
            localStorage.setItem(storageKey, JSON.stringify(schedule));
        } catch {
            throw new Error('El navegador no pudo guardar el itinerario.');
        }
    }

    function preferredWeek(weeks, now = new Date()) {
        const parts = Object.fromEntries(guatemalaDate.formatToParts(now).map(({ type, value }) => [type, value]));
        const today = `${parts.year}-${parts.month}-${parts.day}`;
        return weeks.find(week => week.saturday >= today)?.saturday || weeks.at(-1)?.saturday;
    }

    function weekLabel(saturday) {
        return `Sábado ${dateFormat.format(new Date(saturday))}`;
    }

    function serviceLabel(date) {
        const day = new Date(date);
        return `${label(dayNames[day.getUTCDay()].toUpperCase())} ${dateShortFormat.format(day)}`;
    }

    function makeSlides(week) {
        const slides = [];
        const sections = [
            { title: 'Predicadores', rows: week.services.map(({ date, preacher }) => ({ label: serviceLabel(date), value: preacher })) },
            { title: 'Responsables de la semana', rows: week.duties }
        ];
        for (const { title, rows } of sections) {
            for (let index = 0; index < rows.length; index += 3) {
                slides.push({ type: 'schedule', saturday: week.saturday, dateLabel: weekLabel(week.saturday), title, rows: rows.slice(index, index + 3) });
            }
        }
        return slides;
    }

    return { readExcel, load, save, preferredWeek, weekLabel, serviceLabel, makeSlides };
})();
