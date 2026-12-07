const ScheduleController = (() => {
    'use strict';

    function init({ project, queue, refresh, importedWeeks }) {
        let schedule = ScheduleModel.load();
        let selectedDate = ScheduleModel.preferredWeek(schedule?.weeks || []);
        let editing = false;
        let busy = false;
        const choose = document.getElementById('btnChooseSchedule');
        const filePicker = document.getElementById('scheduleFileInput');
        const form = document.getElementById('scheduleForm');

        const selectedWeek = () => schedule?.weeks.find(week => week.saturday === selectedDate);
        const render = () => ScheduleView.render(schedule, selectedWeek(), editing, busy);

        choose.addEventListener('click', () => filePicker.click());
        filePicker.addEventListener('change', async () => {
            const file = filePicker.files?.[0];
            if (!file || busy || editing) return;
            busy = true;
            render();
            ScheduleView.setStatus('Leyendo el itinerario…');
            try {
                const imported = await ScheduleModel.readExcel(file);
                ScheduleModel.save(imported);
                schedule = imported;
                importedWeeks(imported.weeks);
                selectedDate = imported.weeks.some(week => week.saturday === selectedDate)
                    ? selectedDate : ScheduleModel.preferredWeek(imported.weeks);
                ScheduleView.setStatus(`Semanas cargadas: ${imported.weeks.length}.`);
            } catch (error) {
                ScheduleView.setStatus(error.message || 'No se pudo importar el itinerario.', true);
            } finally {
                filePicker.value = '';
                busy = false;
                render();
            }
        });

        document.getElementById('scheduleWeekSelect').addEventListener('change', event => {
            selectedDate = event.target.value;
            ScheduleView.setStatus('');
            render();
        });
        document.getElementById('btnEditSchedule').addEventListener('click', () => {
            editing = true;
            ScheduleView.setStatus('');
            render();
            form.querySelector('input')?.focus();
        });
        document.getElementById('btnCancelScheduleEdit').addEventListener('click', () => {
            editing = false;
            render();
            document.getElementById('btnEditSchedule').focus();
        });
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (!editing || !selectedWeek()) return;
            const data = new FormData(form);
            const edited = selectedWeek();
            const updatedWeek = {
                ...edited,
                services: edited.services.map((service, index) => ({
                    ...service, preacher: String(data.get(`preacher-${index}`) || '').trim()
                })),
                duties: edited.duties.map((duty, index) => ({
                    ...duty, value: String(data.get(`duty-${index}`) || '').trim()
                }))
            };
            const updated = { ...schedule, weeks: schedule.weeks.map(week => week === edited ? updatedWeek : week) };
            try {
                ScheduleModel.save(updated);
            } catch (error) {
                ScheduleView.setStatus(error.message, true);
                return;
            }
            schedule = updated;
            editing = false;
            render();
            refresh(updatedWeek);
            ScheduleView.setStatus('Cambios guardados en este navegador.');
            document.getElementById('btnEditSchedule').focus();
        });
        document.getElementById('btnQueueSchedule').addEventListener('click', () => {
            const week = selectedWeek();
            if (week) ScheduleView.setStatus(queue(week)
                ? 'Semana añadida a Programa del sábado.'
                : 'Esta semana ya está en Programa del sábado.');
        });
        document.getElementById('btnProjectSchedule').addEventListener('click', () => {
            const week = selectedWeek();
            if (week) project(ScheduleModel.makeSlides(week));
        });
        render();
    }

    return { init };
})();
