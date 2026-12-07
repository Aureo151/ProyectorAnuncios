const ScheduleView = (() => {
    'use strict';

    const { escapeHtml } = ProjectorProjectionView;
    const { weekLabel, serviceLabel } = ScheduleModel;

    function entry(name, value, field, editing, optional = false) {
        const content = editing
            ? `<input name="${field}" type="text" value="${escapeHtml(value)}" placeholder="${optional ? '' : 'Por confirmar'}"
                     class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-500">`
            : `<span class="block break-words text-sm ${value ? 'text-slate-100' : 'italic text-slate-400'}">${escapeHtml(value || (optional ? '' : 'Por confirmar'))}</span>`;
        const container = editing ? 'label' : 'div';
        return `<${container} class="block min-w-0 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <span class="mb-1 block text-xs font-semibold text-slate-300">${escapeHtml(name)}</span>
            ${content}
        </${container}>`;
    }

    function render(schedule, week, editing, busy) {
        const select = document.getElementById('scheduleWeekSelect');
        select.innerHTML = schedule
            ? schedule.weeks.map(({ saturday }) => `<option value="${saturday}">${weekLabel(saturday)}</option>`).join('')
            : '<option>Importa un Excel para elegir una semana</option>';
        if (week) select.value = week.saturday;
        select.disabled = !week || editing || busy;
        document.getElementById('btnChooseSchedule').disabled = busy || editing;
        document.getElementById('btnEditSchedule').disabled = !week || editing || busy;
        document.getElementById('btnProjectSchedule').disabled = !week || editing || busy;
        document.getElementById('btnQueueSchedule').disabled = !week || editing || busy;
        document.getElementById('scheduleFileName').textContent = schedule?.filename || '';
        document.getElementById('scheduleEmpty').hidden = Boolean(week);
        document.getElementById('scheduleForm').hidden = !week;
        document.getElementById('scheduleEditActions').hidden = !editing;
        const duties = document.getElementById('scheduleDuties');
        duties.hidden = !week?.duties.length;
        if (!week) return;

        document.getElementById('schedulePreachersList').innerHTML = week.services
            .map(({ date, preacher }, index) => entry(serviceLabel(date), preacher, `preacher-${index}`, editing)).join('');
        document.getElementById('scheduleDutiesList').innerHTML = week.duties
            .map(({ label, value, optional }, index) => entry(label, value, `duty-${index}`, editing, optional)).join('');
    }

    function setStatus(message, error = false) {
        const status = document.getElementById('scheduleStatus');
        status.textContent = message;
        status.classList.toggle('text-rose-300', error);
        status.classList.toggle('text-slate-300', !error);
    }

    return { render, setStatus };
})();
