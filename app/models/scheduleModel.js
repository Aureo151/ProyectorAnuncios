const ScheduleModel = (() => {
    'use strict';

    const storageKey = 'iasd_schedule';
    const monthNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const dayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const dateFormat = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const dateShortFormat = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const guatemalaDate = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Guatemala' });
    const dayMs = 24 * 60 * 60 * 1000;
    const dutiesTitle = 'Responsables de la semana';

    function normalize(value) {
        return String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function isScheduleColumn(name) {
        return /^(fecha|dia|predicador(?:es)?|predicacion)$/.test(normalize(name));
    }

    function normalizeDuties(duties) {
        const rows = duties.filter(duty => !isScheduleColumn(duty.label));
        const index = rows.findIndex(duty => /^diaconisas?$/.test(normalize(duty.label)));
        if (index < 0) {
            rows.push({ label: 'Diaconisa', value: '', optional: true });
        } else if (rows[index].label !== 'Diaconisa' || !rows[index].optional) {
            rows[index] = { ...rows[index], label: 'Diaconisa', optional: true };
        }
        return rows.length === duties.length && rows.every((duty, i) => duty === duties[i]) ? duties : rows;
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

    function parseFullDate(value, date1904) {
        const text = String(value ?? '').trim();
        const ymd = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (ymd) return makeDate(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
        const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (dmy) return makeDate(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
        if (typeof value === 'number' && value > 31) {
            const parsed = XLSX.SSF.parse_date_code(value, { date1904 });
            return parsed ? makeDate(parsed.y, parsed.m - 1, parsed.d) : null;
        }
        return null;
    }

    function parseDay(value, weekday, year, month, previousDate) {
        const text = String(value ?? '').trim();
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
        const dateColumns = headers.flatMap((name, index) => normalize(name) === 'fecha' ? [index] : []);
        const [dayNumberColumn] = dateColumns;
        const preacherColumn = headers.findIndex(value => /^predicador(?:es)?$|^predicacion$/.test(normalize(value)));
        const dayColumn = headers.findIndex(value => normalize(value) === 'dia');
        const roles = headers.map((name, column) => ({ name: label(name), column }))
            .filter(({ name }) => name && !isScheduleColumn(name));
        const roleColumns = new Set(roles.map(role => role.column));
        const spans = (sheet['!merges'] || []).filter(({ s, e }) => s.c === e.c && s.r > headerIndex && roleColumns.has(s.c));
        const yearText = [filename, ...rows.slice(0, headerIndex).flat()].join(' ');
        let year = Number(yearText.match(/\b(20\d{2})\b/)?.[1]);
        let month = -1;
        let previousDate = null;

        for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex++) {
            const row = rows[rowIndex];
            const heading = normalize(row[dayNumberColumn]);
            const headingMatch = heading.match(/^([a-z]+)(?:\s+(?:de\s+)?(20\d{2}))?$/);
            const headingMonth = monthNames.indexOf(headingMatch?.[1]);
            if (headingMonth !== -1) {
                year = Number(headingMatch[2]) || (month > headingMonth ? year + 1 : year);
                month = headingMonth;
                continue;
            }
            const weekday = dayNames.findIndex(day => normalize(day) === normalize(row[dayColumn]));
            const date = dateColumns.map(column => parseFullDate(row[column], date1904)).find(Boolean)
                || parseDay(row[dayNumberColumn], weekday, year, month, previousDate);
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
                duties: normalizeDuties([...week.duties.values()].map(({ label, values }) => ({ label, value: [...values].join(' / ') })))
            }))
        };
    }

    function load() {
        try {
            const value = JSON.parse(localStorage.getItem(storageKey));
            if (!value?.weeks?.length) return null;
            return {
                ...value,
                weeks: value.weeks.map(week => ({ ...week, duties: normalizeDuties(week.duties) }))
            };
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

    function localDate(now) {
        const parts = Object.fromEntries(guatemalaDate.formatToParts(now).map(({ type, value }) => [type, value]));
        const today = `${parts.year}-${parts.month}-${parts.day}`;
        return today;
    }

    function currentSaturday(now = new Date()) {
        return weekEnd(new Date(localDate(now)));
    }

    function preferredWeek(weeks, now = new Date()) {
        const today = localDate(now);
        return weeks.find(week => week.saturday >= today)?.saturday || weeks.at(-1)?.saturday;
    }

    function weekLabel(saturday) {
        return `Sábado ${dateFormat.format(new Date(saturday))}`;
    }

    function serviceLabel(date) {
        const day = new Date(date);
        return `${label(dayNames[day.getUTCDay()].toUpperCase())} ${dateShortFormat.format(day)}`;
    }

    function groupLastRow(slides) {
        const last = slides.at(-1);
        const previous = slides.at(-2);
        if (!previous || last.title !== previous.title || last.rows.length !== 1 || previous.rows.length >= 4) {
            return slides;
        }
        return [
            ...slides.slice(0, -2),
            { ...previous, rows: [...previous.rows, ...last.rows] }
        ];
    }

    function sectionSlides(saturday, title, rows) {
        const slides = [];
        const dateLabel = weekLabel(saturday);
        for (let index = 0; index < rows.length; index += 3) {
            slides.push({ type: 'schedule', saturday, dateLabel, title, rows: rows.slice(index, index + 3) });
        }
        return groupLastRow(slides);
    }

    function makeSlides(week) {
        const preachers = week.services.map(({ date, preacher }) => ({ label: serviceLabel(date), value: preacher }));
        return [
            ...sectionSlides(week.saturday, 'Predicadores', preachers),
            ...sectionSlides(week.saturday, dutiesTitle, week.duties)
        ];
    }

    function reviseSavedSlides(slides, slideIndex = 0) {
        const updated = [];
        let changed = false;
        let nextIndex = slideIndex;
        for (let start = 0; start < slides.length;) {
            const first = slides[start];
            let end = start + 1;
            let group = [first];
            let offset = slideIndex - start;
            if (first.type === 'schedule') {
                while (slides[end]?.type === 'schedule' && slides[end].saturday === first.saturday) end++;
                group = slides.slice(start, end);
                const dutySlides = group.filter(slide => slide.title === dutiesTitle);
                const duties = dutySlides.flatMap(slide => slide.rows);
                const revised = normalizeDuties(duties);
                const otherSlides = group.filter(slide => slide.title !== dutiesTitle);
                const preachers = groupLastRow(otherSlides);
                const responsibilities = revised === duties
                    ? groupLastRow(dutySlides)
                    : sectionSlides(first.saturday, dutiesTitle, revised);
                if (preachers !== otherSlides || responsibilities !== dutySlides) {
                    if (preachers !== otherSlides && offset >= preachers.length) offset--;
                    group = [
                        ...preachers,
                        ...responsibilities
                    ];
                    changed = true;
                }
            }
            if (slideIndex >= start && slideIndex < end) {
                nextIndex = updated.length + Math.min(offset, group.length - 1);
            }
            updated.push(...group);
            start = end;
        }
        return { slides: changed ? updated : slides, slideIndex: nextIndex };
    }

    return { readExcel, load, save, currentSaturday, preferredWeek, weekLabel, serviceLabel, makeSlides, reviseSavedSlides };
})();
