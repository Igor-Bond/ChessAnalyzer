/**
 * Экраны целиком: от новой партии до разбора.
 *
 * Нажимаются настоящие кнопки настоящего приложения: ошибки живут в стыках —
 * в кнопке, которую никто не слушает, в ходе, который ввёлся, но не
 * сохранился, в разборе, который начался и не кончился.
 */

import { describe, it, equal, assert } from '../runner.js';
import { app } from '../../js/app.js';
import { actions } from '../../js/core/actions.js';
import { хранилище } from '../../js/core/store.js';
import { распознавание } from '../../js/core/recognize.js';
import { разобратьОтвет } from '../../js/core/scoresheet.js';
import { новаяПартия } from '../../js/core/game.js';
import { синхронизация } from '../../js/core/autosync.js';
import { установка } from '../../js/core/install.js';
import { задачник, изLichess } from '../../js/core/puzzles.js';
import { сброситьЗадачи } from '../../js/modules/puzzles.js';
import { разобратьДоску } from '../../js/core/boardread.js';
import { Chess } from '../../js/core/chess.js';
import { МАТ_В_ДВА, МАТ_В_ОДИН, поддельнаяЗагрузка, партияСРазбором } from './puzzles.test.js';

const экран = () => document.getElementById('screen');

let поднято = false;

function поднять() {
    if (поднято) return;
    app.init();
    поднято = true;
}

/** Ждать условия — с пределом, чтобы зависание было провалом, а не вечным ожиданием. */
async function дождаться(условие, подпись, срок = 5000) {
    const край = Date.now() + срок;

    while (Date.now() < край) {
        if (условие()) return;
        await new Promise((r) => setTimeout(r, 25));
    }

    throw new Error(`Не дождались: ${подпись}`);
}

async function нажать(селектор) {
    const el = экран().querySelector(селектор);
    if (!el) throw new Error(`Нет на экране: ${селектор}`);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    // Обработчик выполняется не сразу, а следующей задачей (см. actions.js)
    await new Promise((r) => setTimeout(r, 0));
    return el;
}

async function ввестиХод(текст) {
    const поле = экран().querySelector('#move-input');
    if (!поле) throw new Error('Нет поля хода');
    поле.value = текст;
    поле.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
}

/** Кнопки, которые никто не слушает: нажимаются и молчат. */
function немыеКнопки() {
    const имена = actions.names();
    const немые = [];

    for (const el of экран().querySelectorAll('[data-action]')) {
        if (!имена.click.includes(el.dataset.action)) немые.push(el.dataset.action);
    }
    for (const el of экран().querySelectorAll('[data-change]')) {
        if (!имена.change.includes(el.dataset.change)) немые.push(el.dataset.change);
    }
    for (const el of экран().querySelectorAll('[data-submit]')) {
        if (!имена.submit.includes(el.dataset.submit)) немые.push(el.dataset.submit);
    }

    return [...new Set(немые)];
}

describe('Экраны', () => {
    it('архив открывается, немых кнопок нет', async () => {
        хранилище.стереть();
        поднять();
        app.go('архив');
        assert(экран().querySelector('[data-action="новая"]'), 'нет кнопки новой партии');
        equal(немыеКнопки(), []);
    });

    it('новая партия → ввод; ходы текстом и нажатиями по доске', async () => {
        app.go('архив');
        await нажать('[data-action="новая"]');
        await дождаться(() => app.route.name === 'ввод', 'экран ввода');
        equal(немыеКнопки(), []);

        await ввестиХод('e4');
        await ввестиХод('e5');
        await ввестиХод('Sf3');

        // Ход нажатиями: конь b8 на c6
        await нажать('[data-square="b8"]');
        assert(экран().querySelectorAll('.board .target').length > 0, 'нет подсказки, куда можно пойти');
        await нажать('[data-square="c6"]');

        const п = хранилище.партия(app.route.param);
        equal(п.ходы, ['e4', 'e5', 'Nf3', 'Nc6']);
    });

    it('троекратное повторение не закрывает ввод и не ставит ничью', async () => {
        const п = хранилище.партия(app.route.param);
        const копия = хранилище.сохранить({ ...п, id: `${п.id}rep`, ходы: [], результат: '*' });

        // Вернуться к прежней партии обязательно: на ней стоят следующие проверки
        try {
            app.go('ввод', копия.id);
            for (const ход of ['Sf3', 'Sf6', 'Sg1', 'Sg8', 'Sf3', 'Sf6', 'Sg1', 'Sg8']) await ввестиХод(ход);

            equal(хранилище.партия(копия.id).ходы.length, 8);
            assert(!экран().querySelector('#move-input').disabled, 'ввод закрыт после повторения');
            equal(хранилище.партия(копия.id).результат, '*');
        } finally {
            хранилище.удалить(копия.id);
            app.go('ввод', п.id);
        }
    });

    it('невозможный ход — сообщение, набранное не стирается', async () => {
        await ввестиХод('Lxe5');
        await дождаться(() => экран().querySelector('.form-error'), 'сообщение об ошибке');
        equal(экран().querySelector('#move-input').value, 'Lxe5');
        equal(хранилище.партия(app.route.param).ходы.length, 4);
    });

    it('отмена хода', async () => {
        await нажать('[data-action="отменить-ход"]');
        equal(хранилище.партия(app.route.param).ходы, ['e4', 'e5', 'Nf3']);
    });

    it('вставка текста заменяет ходы и берёт заголовки', async () => {
        await нажать('[data-action="вставка"]');
        const поле = экран().querySelector('.paste-text');
        поле.value = '[White "Igor"]\n[Black "Klaus"]\n1. e4 e5 2. Lc4 Sc6 3. Dh5 Sf6 4. D:f7#';
        await нажать('[data-action="взять-текст"]');

        const п = хранилище.партия(app.route.param);
        equal(п.ходы, ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
        equal(п.белые, 'Igor');
        equal(п.результат, '1-0', 'мат — результат ставится сам');
    });

    it('разбор: движок проходит партию, классы и сводка на экране', async () => {
        хранилище.настроить({ глубина: 10 });
        const id = app.route.param;

        await нажать('[data-action="к-разбору"]');
        await дождаться(() => app.route.name === 'разбор', 'экран разбора');
        equal(немыеКнопки(), []);

        await дождаться(() => {
            const п = хранилище.партия(id);
            return п.разбор?.оценки?.length === 8 && !экран().querySelector('.progress-card');
        }, 'конец разбора', 60000);

        assert(экран().querySelector('.summary'), 'нет сводки');
        assert(экран().querySelector('.graph'), 'нет графика');
        assert(экран().querySelector('.mv-зевок'), 'зевок Sf6 не отмечен в списке ходов');
        equal(немыеКнопки(), []);
    });

    it('листание: к ходу, вперёд, назад; знак класса на доске', async () => {
        await нажать('[data-action="к-ходу"][data-ply="6"]');
        assert(экран().querySelector('.board .badge-зевок'), 'нет знака зевка на доске');
        assert(экран().querySelector('.board .arrow-best'), 'нет стрелки лучшего хода');
        assert(/Зевок/.test(экран().querySelector('.move-card').textContent), 'карточка хода не про зевок');

        await нажать('[data-action="вперёд"]');
        assert(экран().querySelector('.board .badge-единственный'), 'Dxf7# не отмечен единственным ходом');

        await нажать('[data-action="назад"]');
        await нажать('[data-action="назад"]');
        assert(экран().querySelector('.mv-btn.on[data-ply="5"]'), 'выделен не тот ход');
    });

    it('вариант: показать лучший ход на доске и вернуться', async () => {
        await нажать('[data-action="к-ходу"][data-ply="6"]');
        await нажать('[data-action="вариант"][data-kind="лучший"]');
        assert(экран().querySelector('.move-card.variation'), 'вариант не открылся');
        equal(немыеКнопки(), []);

        await нажать('[data-action="выйти-из-варианта"]');
        assert(!экран().querySelector('.move-card.variation'), 'вариант не закрылся');
    });

    it('смена партии посреди разбора: новая разбирается, а не висит на чужом прогрессе', async () => {
        хранилище.настроить({ глубина: 10 });

        const длинная = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5',
            'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7', 'c4', 'c6', 'cxb5', 'axb5'];
        const а = хранилище.сохранить({ ...новаяПартия(), белые: 'A', ходы: длинная });
        const б = хранилище.сохранить({ ...новаяПартия(), белые: 'B', ходы: ['d4', 'd5', 'c4'] });

        app.go('разбор', а.id);
        await дождаться(() => (хранилище.партия(а.id).разбор?.оценки?.length || 0) >= 2, 'разбор A начался', 20000);

        // Назад в архив и сразу другую партию — пока A досчитывает позицию
        app.go('архив');
        app.go('разбор', б.id);

        await дождаться(() => хранилище.партия(б.id).разбор?.оценки?.length === 4
            && !экран().querySelector('.progress-card'), 'конец разбора B', 20000);
        assert(экран().querySelector('.summary'), 'нет сводки B');
        assert(!/A —/.test(экран().querySelector('h1').textContent), 'на экране чужая партия');

        хранилище.удалить(а.id);
        хранилище.удалить(б.id);
        app.go('архив');
    });

    it('архив показывает точность разобранной партии; настройки открываются', async () => {
        app.go('архив');
        assert(экран().querySelector('.game-acc b'), 'нет точности в карточке');

        app.go('настройки');
        equal(немыеКнопки(), []);
        await нажать('[data-action="нотация"][data-value="ru"]');
        equal(хранилище.настройки().нотация, 'ru');

        хранилище.стереть();
        app.go('архив');
    });

    it('фото бланка: снимок → чтение → вопрос → ручной ход → партия', async () => {
        хранилище.стереть();
        хранилище.настроить({ ключ: 'тестовый-ключ', глубина: 10 });

        // Второй взгляд — тоже без Google: здесь он ничего не выбирает
        распознавание.задатьУточнителя(async () => ({ answers: [] }));

        // Вместо Google — ответ, сочинённый как настоящий: одна клетка
        // спорная, одна пустая
        let отправлено = null;
        распознавание.задатьИсполнителя(async (снимки) => {
            отправлено = снимки;
            return разобратьОтвет({
                white: 'Igor', black: 'Klaus',
                moves: [
                    { n: 1, w: ['e4'], b: ['e6', 'c6'], wBox: [100, 100, 140, 300], bBox: [100, 320, 140, 520] },
                    { n: 2, w: [], b: ['d5'], wBox: [150, 100, 190, 300] }
                ]
            });
        });

        app.go('архив');
        await нажать('[data-action="новая-по-фото"]');
        await дождаться(() => app.route.name === 'фото', 'экран фото');
        equal(немыеКнопки(), []);

        // Камера и галерея — разные поля: одно поле с multiple Android
        // открывает без камеры (Р-27)
        assert(экран().querySelector('input[type="file"][capture="environment"]:not([multiple])'), 'нет поля камеры');
        assert(экран().querySelector('input[type="file"][multiple]:not([capture])'), 'нет поля галереи');

        // Снимок — нарисованный тут же холст: настоящий файл через настоящий input
        const холст = document.createElement('canvas');
        холст.width = 600;
        холст.height = 400;
        холст.getContext('2d').fillRect(0, 0, 50, 50);
        const файл = new File([await new Promise((r) => холст.toBlob(r, 'image/png'))], 'бланк.png', { type: 'image/png' });

        const поле = экран().querySelector('input[type="file"]');
        const dt = new DataTransfer();
        dt.items.add(файл);
        поле.files = dt.files;
        поле.dispatchEvent(new Event('change', { bubbles: true }));

        await дождаться(() => экран().querySelector('[data-action="распознать"]'), 'кнопка чтения после выбора снимка');
        await нажать('[data-action="распознать"]');
        await дождаться(() => экран().querySelector('.recog-sum'), 'итог сверки');

        equal(отправлено.length, 1);
        assert(отправлено[0].data.length > 100 && отправлено[0].mime === 'image/jpeg', 'снимок не уменьшен в JPEG');
        equal(немыеКнопки(), []);

        // Первый вопрос — спорный ответ чёрных; выбираем c6
        assert(экран().querySelector('[data-action="выбрать-вариант"][data-san="c6"]'), 'нет варианта c6');
        await нажать('[data-action="выбрать-вариант"][data-san="c6"]');

        // Дальше — пустая клетка 2. хода белых: чтение не встаёт (Р-34), а
        // ставит догадку и отмечает её; вписываем написанный ход сами
        await дождаться(() => экран().querySelector('#manual-move'), 'поле ручного хода');
        assert(экран().querySelector('.mv-btn.st-догадка'), 'догадка на месте пустой клетки не отмечена');
        await нажать('.mv-btn.st-догадка');
        экран().querySelector('#manual-move').value = 'd4';
        экран().querySelector('#manual-move').closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 0));

        await дождаться(() => /Вся запись сходится/.test(экран().textContent), 'запись сошлась после ручного хода');

        const id = app.route.param;
        await нажать('[data-action="взять-партию"]');
        await дождаться(() => app.route.name === 'разбор', 'переход к разбору');

        const п = хранилище.партия(id);
        equal(п.ходы, ['e4', 'c6', 'd4', 'd5']);
        equal(п.белые, 'Igor');

        распознавание.задатьИсполнителя(null);
        распознавание.задатьУточнителя(null);
        app.go('архив');
    });

    it('фото бланка: спорная клетка перечитывается крупно и с вариантами — без вопроса человеку', async () => {
        хранилище.стереть();
        хранилище.настроить({ ключ: 'тестовый-ключ', глубина: 10 });

        // Первое чтение: «Sf4» вместо Sf3 — ходом не становится, будет догадка
        распознавание.задатьИсполнителя(async () => разобратьОтвет({
            // Места клеток — рамкой блока, как отвечает модель теперь (Р-37)
            blocks: [{ page: 0, first: 1, last: 20, box: [100, 50, 900, 560], whiteX: 100, blackX: 320 }],
            moves: [
                { n: 1, w: ['e4'], b: ['e5'] },
                { n: 2, w: ['Sf4'], b: ['Sc6'] }
            ]
        }));

        let спрошено = null;
        распознавание.задатьУточнителя(async (клетки) => {
            спрошено = клетки;
            const к = клетки.findIndex((x) => x.полуход === 2);
            return { answers: [{ image: к + 1, choice: клетки[к].варианты.indexOf('Nf3') + 1, reading: 'Sf3' }] };
        });

        try {
            app.go('архив');
            await нажать('[data-action="новая-по-фото"]');
            await дождаться(() => app.route.name === 'фото', 'экран фото');

            const холст = document.createElement('canvas');
            холст.width = 600;
            холст.height = 400;
            холст.getContext('2d').fillRect(0, 0, 50, 50);
            const файл = new File([await new Promise((r) => холст.toBlob(r, 'image/png'))], 'бланк.png', { type: 'image/png' });
            const поле = экран().querySelector('input[type="file"]');
            const dt = new DataTransfer();
            dt.items.add(файл);
            поле.files = dt.files;
            поле.dispatchEvent(new Event('change', { bubbles: true }));

            await дождаться(() => экран().querySelector('[data-action="распознать"]'), 'кнопка чтения');
            await нажать('[data-action="распознать"]');
            await дождаться(() => экран().querySelector('.recog-sum'), 'итог сверки');

            // Второй взгляд идёт в фоне (Р-37): партия на экране раньше, уточнение — следом
            await дождаться(() => /перечитаны крупно: 1/.test(экран().textContent), 'строка о втором взгляде');
            assert(спрошено, 'второй взгляд не спрашивали');
            assert(спрошено.some((к) => к.полуход === 2 && к.варианты.includes('Nf3')), 'нет спорной клетки 2. хода белых с Sf3 в вариантах');
            assert(спрошено.every((к) => к.снимок.mime === 'image/jpeg' && к.снимок.data.length > 100), 'вырезка не отправлена');

            assert(/Вся запись сходится/.test(экран().textContent), 'вопросы остались');

            const id = app.route.param;
            await нажать('[data-action="взять-партию"]');
            await дождаться(() => app.route.name === 'разбор', 'переход к разбору');
            equal(хранилище.партия(id).ходы, ['e4', 'e5', 'Nf3', 'Nc6']);
        } finally {
            распознавание.задатьИсполнителя(null);
            распознавание.задатьУточнителя(null);
            app.go('архив');
        }
    });

    it('обмен: включается из настроек, отправляет архив, состояние видно в архиве', async () => {
        хранилище.стереть();
        const п = хранилище.сохранить({ ...новаяПартия(), белые: 'Igor', ходы: ['e4', 'e5'] });

        // Облако без Google: вход «уже выполнен» (как после трекера), сервер в памяти
        const наСервере = new Map();
        синхронизация.задатьОблако({
            кто: async () => ({ uid: 'u1', email: 'igor@example.com', имя: 'Igor' }),
            войти: async () => null,
            адаптер: async () => ({
                async отправить(список) { for (const з of список) наСервере.set(з.id, з); },
                async получить() { return { записи: [], курсор: 0 }; }
            })
        });

        try {
            app.go('настройки');
            equal(немыеКнопки(), []);
            await нажать('[data-action="обмен-включить"]');

            await дождаться(() => наСервере.has(п.id) && !синхронизация.состояние.идёт, 'архив отправлен');
            assert(хранилище.обмен().включён, 'обмен не включился');
            await дождаться(() => /igor@example\.com/.test(экран().textContent), 'вход показан в настройках');
            equal(немыеКнопки(), []);

            app.go('архив');
            assert(/Синхронизировано/.test(экран().querySelector('.sync-line')?.textContent || ''), 'нет строки обмена в архиве');

            app.go('настройки');
            await нажать('[data-action="обмен-выключить"]');
            assert(!хранилище.обмен().включён, 'обмен не выключился');
            assert(хранилище.партия(п.id), 'выключение стёрло партии');
        } finally {
            синхронизация.выключить();
            синхронизация.задатьОблако(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('закрытое окно входа не включает обмен', async () => {
        хранилище.стереть();
        синхронизация.задатьОблако({ кто: async () => null, войти: async () => null, адаптер: async () => { throw new Error('нельзя'); } });

        try {
            app.go('настройки');
            await нажать('[data-action="обмен-включить"]');
            await new Promise((r) => setTimeout(r, 50));
            assert(!хранилище.обмен().включён, 'обмен включился без входа');
            assert(экран().querySelector('[data-action="обмен-включить"]'), 'кнопка включения пропала');
        } finally {
            синхронизация.задатьОблако(null);
            app.go('архив');
        }
    });

    it('установка: кнопка в архиве появляется, только когда Chrome готов', async () => {
        установка.init();
        установка.сбросить();

        app.go('архив');
        assert(!экран().querySelector('.install-btn'), 'кнопка установки без готовности Chrome');

        const e = new Event('beforeinstallprompt', { cancelable: true });
        let показано = false;
        e.prompt = () => { показано = true; };
        e.userChoice = Promise.resolve({ outcome: 'dismissed' });
        window.dispatchEvent(e);
        app.render();

        assert(экран().querySelector('.install-btn'), 'кнопка не появилась');
        equal(немыеКнопки(), []);
        await нажать('.install-btn');
        await new Promise((r) => setTimeout(r, 10));
        assert(показано, 'окно установки не показано');
        assert(!экран().querySelector('.install-btn'), 'кнопка осталась после установки');
    });

    it('фото без ключа: подсказка про настройки, чтение недоступно', async () => {
        хранилище.стереть();
        app.go('архив');
        await нажать('[data-action="новая-по-фото"]');
        assert(экран().querySelector('.warn-card [data-action="настройки"]'), 'нет подсказки про ключ');
        app.go('архив');
    });

    it('настройки: ключ сохраняется и показывается только хвостом', async () => {
        хранилище.стереть();
        app.go('настройки');
        equal(немыеКнопки(), []);

        const форма = экран().querySelector('[data-submit="ключ"]');
        форма.querySelector('input').value = 'AIzaSyTEST-1234';
        форма.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 0));

        equal(хранилище.настройки().ключ, 'AIzaSyTEST-1234');
        assert(экран().textContent.includes('••••••1234'), 'хвост ключа не показан');
        assert(!экран().textContent.includes('AIzaSyTEST'), 'ключ виден целиком');
        хранилище.стереть();
    });

});

describe('Экраны: найденное ревизией', () => {
    it('обмен включён, а вход слетел — в настройках есть «Войти»', async () => {
        хранилище.стереть();
        хранилище.настроитьОбмен({ включён: true });
        синхронизация.задатьОблако({ кто: async () => null, войти: async () => null, адаптер: async () => { throw new Error('Вход не выполнен'); } });

        try {
            app.go('настройки');
            await синхронизация.сейчас();
            app.render();
            assert(экран().querySelector('[data-action="обмен-войти"]'), 'нет кнопки «Войти»');
            equal(немыеКнопки(), []);
        } finally {
            синхронизация.выключить();
            синхронизация.задатьОблако(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('двойное нажатие «Включить обмен» — одно окно входа', async () => {
        хранилище.стереть();
        let окон = 0;
        синхронизация.задатьОблако({
            кто: async () => null,
            войти: async () => { окон++; await new Promise((r) => setTimeout(r, 100)); return null; },
            адаптер: async () => { throw new Error('нет'); }
        });

        try {
            app.go('настройки');
            const кнопка = экран().querySelector('[data-action="обмен-включить"]');
            кнопка.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            кнопка.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 250));
            equal(окон, 1, 'окно входа открыто дважды');
        } finally {
            синхронизация.задатьОблако(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('разбор виден с первого мгновения: карточка хода работы, а не «ещё не делался»', async () => {
        хранилище.стереть();
        // Партия длинная: её быстрый проход дольше окна ожидания, и до правки
        // экран за это время карточку хода работы не показывал — значит,
        // проверка ловит ошибку, а не опережает её
        const ходы = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5',
            'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7', 'c4', 'c6', 'cxb5', 'axb5'];
        const п = хранилище.сохранить({ ...новаяПартия(), ходы });
        app.go('разбор', п.id);

        const край = Date.now() + 40;
        while (Date.now() < край && !экран().querySelector('.progress-card')) await new Promise((r) => setTimeout(r, 10));

        const видно = экран().textContent.replace(/\s+/g, ' ').slice(0, 160);
        assert(экран().querySelector('.progress-card'), `нет карточки хода разбора сразу после открытия; на экране: ${видно}`);
        assert(!/ещё не делался/.test(экран().textContent), 'видна карточка «Разбор ещё не делался»');
        app.go('архив');
        хранилище.стереть();
    });

    it('набранный текст переживает перерисовку экрана', async () => {
        хранилище.стереть();
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4'] });
        app.go('ввод', п.id);
        // Экран на странице проверок спрятан, а в спрятанное поле фокус не
        // ставится — на время проверки показываем
        const обёртка = экран().parentElement;
        обёртка.hidden = false;
        try {
            const поле = экран().querySelector('#move-input');
            поле.focus();
            поле.value = 'Sf';
            app.render({ фон: true });
            equal(экран().querySelector('#move-input').value, 'Sf', 'перерисовка стёрла набранное');
        } finally {
            обёртка.hidden = true;
        }
        app.go('архив');
        хранилище.стереть();
    });

    it('отмена хода не стирает вписанный вручную результат', async () => {
        хранилище.стереть();
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4', 'e5', 'Nf3'], результат: '0-1' });
        app.go('ввод', п.id);
        await нажать('[data-action="отменить-ход"]');
        equal(хранилище.партия(п.id).результат, '0-1');
        app.go('архив');
        хранилище.стереть();
    });

    it('брошенная пустая партия не остаётся в архиве', async () => {
        хранилище.стереть();
        app.go('архив');
        await нажать('[data-action="новая"]');
        await дождаться(() => app.route.name === 'ввод', 'экран ввода');
        app.go('архив');
        equal(хранилище.партии().length, 0, 'пустая партия осталась');
        assert(!/пустая/.test(экран().textContent), 'карточка пустой партии в архиве');
    });
});

describe('Правка записанных ходов', () => {
    it('ход посреди партии исправляется текстом, остальное переигрывается', async () => {
        хранилище.стереть();
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] });
        app.go('ввод', п.id);
        equal(немыеКнопки(), []);

        await нажать('[data-action="править-ход"][data-ply="2"]');
        assert(экран().querySelector('.edit-card'), 'карточка правки не открылась');
        equal(немыеКнопки(), []);

        const поле = экран().querySelector('#edit-input');
        поле.value = 'e6';
        поле.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 0));

        equal(хранилище.партия(п.id).ходы, ['e4', 'e6', 'Nf3', 'Nc6', 'Bb5', 'a6']);
        assert(/сходится/.test(экран().textContent), 'не сказано, что партия сошлась');

        await нажать('[data-action="вернуть-правку"]');
        equal(хранилище.партия(п.id).ходы, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    });

    it('правка ходом по доске; ставший невозможным хвост обрезается с объяснением', async () => {
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6'] });
        app.go('ввод', п.id);

        // 3. Lb5 → Lc4 ходом по доске: слон f1 на c4
        await нажать('[data-action="править-ход"][data-ply="5"]');
        await нажать('[data-square="f1"]');
        await нажать('[data-square="c4"]');

        equal(хранилище.партия(п.id).ходы, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'a6']);
        assert(/стали невозможны/.test(экран().textContent), 'не объяснено, почему ходы убраны');
    });

    it('удалить ход и все после', async () => {
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['d4', 'd5', 'c4', 'e6'] });
        app.go('ввод', п.id);
        await нажать('[data-action="править-ход"][data-ply="3"]');
        await нажать('[data-action="удалить-с-хода"]');
        equal(хранилище.партия(п.id).ходы, ['d4', 'd5']);
    });

    it('из разбора «Исправить ход» ведёт сразу к правке этого хода', async () => {
        хранилище.настроить({ глубина: 10 });
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4', 'e5', 'Qh5', 'Nc6'] });
        app.go('разбор', п.id);
        await дождаться(() => хранилище.партия(п.id).разбор?.оценки?.length === 5 && !экран().querySelector('.progress-card'), 'разбор', 30000);

        await нажать('[data-action="к-ходу"][data-ply="3"]');
        await нажать('[data-action="исправить-ход"]');
        await дождаться(() => app.route.name === 'ввод', 'экран ввода');
        assert(экран().querySelector('.edit-card'), 'правка не открыта');
        assert(экран().querySelector('.mv-edit.on[data-ply="3"]'), 'открыта правка не того хода');

        app.go('архив');
        хранилище.стереть();
    });
});

describe('Детально', () => {
    it('открывается из сводки, переключает игроков, ведёт к ходу в разборе', async () => {
        хранилище.стереть();
        хранилище.настроить({ глубина: 10 });
        const п = хранилище.сохранить({ ...новаяПартия(), белые: 'Igor', чёрные: 'Klaus', ходы: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'] });
        app.go('разбор', п.id);
        await дождаться(() => хранилище.партия(п.id).разбор?.оценки?.length === 8 && !экран().querySelector('.progress-card'), 'разбор', 30000);

        await нажать('[data-action="детально"]');
        await дождаться(() => app.route.name === 'детально', 'экран «Детально»');
        equal(немыеКнопки(), []);
        assert(экран().querySelector('.dgraph .dbar'), 'нет графика точности по ходам');

        await нажать('[data-action="детально-сторона"][data-side="b"]');
        assert(экран().querySelector('.side-tab.on').textContent.includes('Klaus'), 'не переключилось на чёрных');
        assert(/Sf6/.test(экран().textContent), 'зевок Sf6 не в списке ошибок чёрных');

        // Нажатие на ошибку — разбор на этом ходе
        const ошибка = [...экран().querySelectorAll('.key-item')].find((el) => /Sf6/.test(el.textContent));
        ошибка.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await дождаться(() => app.route.name === 'разбор', 'переход к разбору');
        assert(экран().querySelector('.mv-btn.on[data-ply="6"]'), 'разбор открыт не на ходе 3…Sf6');

        app.go('архив');
        хранилище.стереть();
    });
});

describe('Свободная доска', () => {
    it('из архива: своя игра ходами по доске', async () => {
        хранилище.стереть();
        app.go('архив');
        await нажать('[data-action="свободная-доска"]');
        await дождаться(() => app.route.name === 'доска', 'свободная доска');
        equal(немыеКнопки(), []);

        await нажать('[data-square="e2"]');
        await нажать('[data-square="e4"]');
        assert(экран().querySelector('.free-moves .var-mv'), 'ход не появился в списке');
    });

    it('доигрыш движком: ферзь против короля — до мата', async () => {
        хранилище.настроить({ глубина: 10 });
        app.go('доска', '8/8/8/4k3/8/8/8/3QK3 w - - 0 1');
        await нажать('[data-action="доиграть"]');
        await дождаться(() => /Мат — победили белые/.test(экран().textContent), 'мат в доигрыше', 60000);
        assert(экран().querySelectorAll('.free-moves .var-mv').length > 4, 'ходов доигрыша слишком мало');
        equal(немыеКнопки(), []);

        // Назад по ходам и доигрыш оттуда — с этого места
        await нажать('[data-action="доска-в-начало"]');
        await нажать('[data-action="доска-вперёд"]');
        assert(/отсюда/.test(экран().querySelector('[data-action="доиграть"]').textContent), 'нет «доиграть отсюда» после листания назад');
    });

    it('расстановка: без короля — отказ; с королями и ферзём — к доигрышу', async () => {
        app.go('доска', 'расстановка');
        equal(немыеКнопки(), []);
        await нажать('[data-action="расстановка-очистить"]');
        await нажать('[data-action="расстановка-фигура"][data-piece="wK"]');
        await нажать('[data-square="e1"]');
        await нажать('[data-action="расстановка-готово"]');
        assert(/Нет чёрного короля/.test(экран().textContent), 'нет отказа без чёрного короля');

        await нажать('[data-action="расстановка-фигура"][data-piece="bK"]');
        await нажать('[data-square="e8"]');
        await нажать('[data-action="расстановка-фигура"][data-piece="wQ"]');
        await нажать('[data-square="d1"]');
        await нажать('[data-action="расстановка-готово"]');

        assert(экран().querySelector('[data-action="доиграть"]:not([disabled])'), 'не перешли к доигрышу');
        equal(экран().querySelectorAll('.board .piece').length, 3);
    });

    it('из разбора «Доиграть отсюда» — та же позиция на свободной доске', async () => {
        хранилище.стереть();
        хранилище.настроить({ глубина: 10 });
        const п = хранилище.сохранить({ ...новаяПартия(), ходы: ['e4', 'e5', 'Nf3'] });
        app.go('разбор', п.id);
        await нажать('[data-action="к-ходу"][data-ply="2"]');
        await нажать('[data-action="доиграть-отсюда"]');
        await дождаться(() => app.route.name === 'доска', 'свободная доска');
        assert(app.route.param.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w'), `не та позиция: ${app.route.param}`);

        app.go('ввод', п.id);
        assert(экран().querySelector('[data-action="доиграть-с-конца"]'), 'нет «Доиграть движком» на вводе');
        assert(экран().querySelector('[data-action="расставить-позицию"]'), 'нет «Расставить позицию» на вводе');

        app.go('архив');
        хранилище.стереть();
    });
});

describe('Игра против движка', () => {
    const ходов = () => экран().querySelectorAll('.free-moves .var-mv').length;
    const клик = async (откуда, куда) => {
        await нажать(`[data-square="${откуда}"]`);
        await нажать(`[data-square="${куда}"]`);
    };

    it('с главного экрана: белыми, ход — ответ движка, взять назад, разобрать', async () => {
        хранилище.стереть();
        хранилище.настроить({ глубина: 10, уровеньИгры: 'новичок', цветИгры: 'w' });

        app.go('архив');
        await нажать('[data-action="играть-с-движком"]');
        await дождаться(() => app.route.name === 'доска', 'свободная доска');
        equal(немыеКнопки(), []);
        assert(экран().querySelector('.panel-col .card [data-action="игра-начать"]'), 'нет карточки игры');
        assert(экран().querySelector('.panel-col > .card:first-child [data-action="игра-начать"]'), 'карточка игры не первая');

        await нажать('[data-action="игра-начать"]');
        assert(/Ваш ход/.test(экран().textContent), 'не сказано, что ход ваш');
        equal(немыеКнопки(), []);

        await клик('e2', 'e4');
        await дождаться(() => ходов() === 2 && !/думает/.test(экран().textContent), 'ответ движка', 20000);
        assert(/Ваш ход/.test(экран().textContent));

        // Пока ход движка, доска не нажимается: проверим на втором ходе
        await клик('d2', 'd4');
        if (/думает/.test(экран().textContent)) {
            assert(!экран().querySelector('.board [data-action="доска-клетка"]'), 'доска нажимается в ход движка');
        }
        await дождаться(() => ходов() === 4 && !/думает/.test(экран().textContent), 'второй ответ', 20000);

        await нажать('[data-action="игра-назад"]');
        equal(ходов(), 2, 'взят назад не свой ход с ответом');
        assert(/Ваш ход/.test(экран().textContent));

        await нажать('[data-action="игра-разобрать"]');
        await дождаться(() => app.route.name === 'разбор', 'переход к разбору');
        const п = хранилище.партия(app.route.param);
        equal(п.ходы.length, 2);
        equal(п.ходы[0], 'e4');
        equal(п.событие, 'Игра с движком');
        assert(/Stockfish \(Новичок/.test(п.чёрные), п.чёрные);
        equal(п.белые, 'Я');

        app.go('архив');
        хранилище.стереть();
    });

    it('чёрными: движок ходит первым, доска повёрнута к вам', async () => {
        хранилище.настроить({ уровеньИгры: 'новичок', цветИгры: 'b' });
        // Второй вход с главного экрана — заново, а не с конца прошлой игры
        app.go('архив');
        await нажать('[data-action="играть-с-движком"]');
        equal(ходов(), 0, 'вход с главного экрана показал прошлую партию');
        await нажать('[data-action="игра-начать"]');
        await дождаться(() => ходов() === 1 && !/думает/.test(экран().textContent), 'первый ход движка', 20000);
        assert(/Вы — чёрными/.test(экран().textContent));

        // Чёрные внизу: поле h8 — в левом нижнем углу доски
        const h8 = экран().querySelector('.board [data-sq="h8"]');
        assert(Number(h8.getAttribute('x')) === 0 && Number(h8.getAttribute('y')) === 700, 'доска не повёрнута чёрными к игроку');

        await нажать('[data-action="игра-выйти"]');
        assert(экран().querySelector('[data-action="доиграть"]'), 'после выхода нет обычной свободной доски');
        equal(ходов(), 1, 'выход из игры стёр ходы');
        app.go('архив');
    });

    it('мат с позиции — «вы выиграли»; сдача — «победил движок»', async () => {
        хранилище.настроить({ уровеньИгры: 'новичок', цветИгры: 'w' });
        app.go('доска', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
        await нажать('[data-action="игра-начать"]');
        await клик('a1', 'a8');
        assert(/Мат — вы выиграли/.test(экран().textContent), экран().querySelector('.versus-card')?.textContent);
        assert(!экран().querySelector('[data-action="игра-разобрать"]'), 'разбор партии не с начальной позиции');
        equal(немыеКнопки(), []);

        await нажать('[data-action="игра-ещё"]');
        equal(ходов(), 0, '«Ещё партия» не вернула исходную позицию');
        await нажать('[data-action="игра-сдаться"]');
        assert(/Вы сдались/.test(экран().textContent));

        await нажать('[data-action="игра-выйти"]');
        app.go('архив');
        хранилище.стереть();
    });
});

describe('Позиция с фото доски', () => {
    /** Снимок — нарисованный холст через настоящее поле выбора файла. */
    async function выбратьСнимок(селектор, сколько = 1) {
        const холст = document.createElement('canvas');
        холст.width = 400;
        холст.height = 400;
        холст.getContext('2d').fillRect(0, 0, 50, 50);
        const поле = экран().querySelector(селектор);
        if (!поле) throw new Error(`Нет поля: ${селектор}`);
        const dt = new DataTransfer();
        for (let i = 0; i < сколько; i++) {
            dt.items.add(new File([await new Promise((r) => холст.toBlob(r, 'image/png'))], `доска${i}.png`, { type: 'image/png' }));
        }
        поле.files = dt.files;
        поле.dispatchEvent(new Event('change', { bubbles: true }));
    }

    it('снимок → расстановка с отметками → поворот → чей ход → доигрыш', async () => {
        хранилище.стереть();
        хранилище.настроить({ ключ: 'тестовый-ключ', глубина: 10 });

        // Модель «увидела» доску чёрными вниз и не уверена в одной клетке
        let отправлено = null;
        распознавание.задатьЧтецаДоски(async (снимки) => {
            отправлено = снимки[0];
            return разобратьДоску({
                found: true, bottom: 'black', toMove: 'unknown',
                rows: ['...K....', '........', '........', '........', '........', '........', '........', '...k...Q'],
                unsure: [[7, 7]]
            });
        });

        try {
            app.go('доска', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
            assert(экран().querySelector('input[type="file"][data-change="доска-фото"][capture="environment"]'), 'нет кнопки «Сфотографировать доску»');
            await выбратьСнимок('input[type="file"][data-change="доска-фото"]:not([capture])');
            // Снимки копятся: чтение — по кнопке, после того как сняли со всех сторон
            await дождаться(() => экран().querySelector('[data-action="доска-фото-прочитать"]'), 'кнопка чтения');
            assert(экран().querySelector('.board-shot img'), 'нет миниатюры снимка');
            await нажать('[data-action="доска-фото-прочитать"]');

            await дождаться(() => экран().querySelector('[data-action="расстановка-повернуть"]'), 'позиция прочитана');
            equal(немыеКнопки(), []);
            assert(отправлено?.mime === 'image/jpeg' && отправлено.data.length > 100, 'снимок не уменьшен в JPEG');

            // Чёрные внизу: нижний ряд снимка, слева направо, — это h8…a8
            const фигуры = () => Object.fromEntries([...экран().querySelectorAll('.board .piece')].map((п) => [п.dataset.at, п.dataset.piece]));
            equal(фигуры(), { e1: 'wK', e8: 'bK', a8: 'wQ' });
            assert(экран().querySelector('.board .hl-doubt'), 'неуверенная клетка не обведена');
            assert(/Чей ход, по снимку не видно/.test(экран().textContent), 'не сказано выбрать, чей ход');

            // Ферзь на a8 даёт шах чёрному королю — при ходе белых так не бывает
            await нажать('[data-action="расстановка-готово"]');
            assert(/шах/.test(экран().querySelector('.form-error')?.textContent || ''), 'нет отказа: шах стороне, что не ходит');

            // Повернуть на пол-оборота — и позиция уже другая; ход чёрных
            await нажать('[data-action="расстановка-повернуть"]');
            await нажать('[data-action="расстановка-повернуть"]');
            equal(фигуры(), { d8: 'wK', d1: 'bK', h1: 'wQ' });
            await нажать('[data-action="расстановка-очередь"][data-side="b"]');
            await нажать('[data-action="расстановка-готово"]');

            assert(экран().querySelector('[data-action="доиграть"]:not([disabled])'), 'не перешли к доигрышу');
            assert(app.route.name === 'доска');
        } finally {
            распознавание.задатьЧтецаДоски(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('доски на снимке нет — понятный отказ, расстановка не тронута', async () => {
        хранилище.настроить({ ключ: 'тестовый-ключ' });
        распознавание.задатьЧтецаДоски(async () => разобратьДоску({ found: false, rows: [], bottom: 'white' }));

        try {
            app.go('доска', 'расстановка');
            await выбратьСнимок('input[type="file"][data-change="доска-фото"]:not([capture])');
            await дождаться(() => экран().querySelector('[data-action="доска-фото-прочитать"]'), 'кнопка чтения');
            await нажать('[data-action="доска-фото-прочитать"]');
            await дождаться(() => экран().querySelector('.form-error'), 'отказ');
            assert(/не нашлось шахматной доски/.test(экран().textContent), экран().querySelector('.form-error').textContent);
            equal(экран().querySelectorAll('.board .piece').length, 32, 'расстановка изменилась');
        } finally {
            распознавание.задатьЧтецаДоски(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('несколько снимков с разных сторон — одно чтение по всем; лишний снимок убирается', async () => {
        хранилище.стереть();
        хранилище.настроить({ ключ: 'тестовый-ключ' });
        let получено = null;
        распознавание.задатьЧтецаДоски(async (снимки) => {
            получено = снимки;
            return разобратьДоску({ found: true, bottom: 'white', rows: ['....k...', '........', '........', '........', '........', '........', '........', '....K..R'] });
        });

        try {
            // Вход с главного экрана — доска открывается заново, без чужих снимков
            app.go('архив');
            await нажать('[data-action="позиция-с-фото"]');
            await дождаться(() => app.route.name === 'доска', 'расстановка');
            // Галерея — сразу три снимка; камера — ещё один
            await выбратьСнимок('input[type="file"][data-change="доска-фото"][multiple]', 3);
            await дождаться(() => экран().querySelectorAll('.board-shot').length === 3, 'три миниатюры');
            await выбратьСнимок('input[type="file"][data-change="доска-фото"][capture="environment"]');
            await дождаться(() => экран().querySelectorAll('.board-shot').length === 4, 'четвёртая миниатюра');
            assert(!экран().querySelector('input[data-change="доска-фото"]'), 'после четырёх снимков ещё предлагают снимать');
            equal(немыеКнопки(), []);

            await нажать('[data-action="доска-фото-убрать"][data-index="1"]');
            equal(экран().querySelectorAll('.board-shot').length, 3);
            assert(/по 3 снимкам/.test(экран().querySelector('[data-action="доска-фото-прочитать"]').textContent));

            await нажать('[data-action="доска-фото-прочитать"]');
            await дождаться(() => экран().querySelector('[data-action="расстановка-повернуть"]'), 'позиция прочитана');
            equal(получено.length, 3, 'не все снимки ушли в чтение');
            assert(/по 3 снимкам/.test(экран().textContent), 'не сказано, по скольким снимкам');
            equal(экран().querySelectorAll('.board .piece').length, 3);
            assert(!экран().querySelector('.board-shot'), 'прочитанные снимки остались ждать');
        } finally {
            распознавание.задатьЧтецаДоски(null);
            хранилище.стереть();
            app.go('архив');
        }
    });

    it('без ключа Gemini — подсказка про настройки вместо кнопок снимка', async () => {
        хранилище.стереть();
        app.go('доска', 'расстановка');
        assert(!экран().querySelector('[data-change="доска-фото"]'), 'кнопки снимка без ключа');
        assert(/ключ Gemini/.test(экран().textContent));
        app.go('архив');
    });
});

describe('Задачи', () => {
    const клик = async (from, to) => {
        await нажать(`[data-square="${from}"]`);
        await нажать(`[data-square="${to}"]`);
    };

    it('lichess: ошибка, ещё раз, ответ соперника, мат — и рейтинг', async () => {
        хранилище.стереть();
        задачник.стереть();
        сброситьЗадачи();
        const загрузка = поддельнаяЗагрузка([МАТ_В_ДВА, МАТ_В_ОДИН]);
        задачник.задатьЗагрузку(загрузка);

        app.go('архив');
        assert(/1500/.test(экран().querySelector('[data-action="задачи"]').textContent), 'на кнопке задач нет рейтинга');
        await нажать('[data-action="задачи"]');
        await дождаться(() => app.route.name === 'задачи', 'меню задач');
        equal(немыеКнопки(), []);

        await нажать('[data-action="задачи-решать"][data-source="lichess"]');
        await дождаться(() => экран().querySelector('.puzzle-card'), 'задача на экране');
        equal(немыеКнопки(), []);
        assert(загрузка.адреса[0].includes('difficulty=normal'), загрузка.адреса[0]);
        assert(/Ход белых/.test(экран().textContent), 'не сказано, чей ход');

        // Неверный ход — любой не из решения и не матующий
        const з = изLichess(МАТ_В_ДВА);
        const неверный = new Chess(з.fen).moves({ verbose: true })
            .find((м) => м.from + м.to !== 'g3g6' && !м.promotion && !м.san.includes('#'));
        await клик(неверный.from, неверный.to);
        assert(экран().querySelector('.puzzle-msg.bad'), 'нет сообщения о неверном ходе');
        const послеОшибки = задачник.состояние().рейтинг;
        assert(послеОшибки < 1500, 'неудача не засчитана в рейтинг');

        await нажать('[data-action="задача-ещё"]');
        await клик('g3', 'g6');
        await дождаться(() => /Продолжайте/.test(экран().textContent), 'ответ соперника', 3000);
        await клик('g6', 'g7');
        assert(/Решено/.test(экран().querySelector('.puzzle-msg').textContent), 'мат не засчитан решением');
        equal(задачник.состояние().рейтинг, послеОшибки, 'вторая попытка подняла рейтинг');
        equal(немыеКнопки(), []);

        // Следующая — мат в один, чисто: рейтинг растёт
        await нажать('[data-action="задача-следующая"]');
        await дождаться(() => экран().querySelector('.puzzle-card') && /800/.test(экран().querySelector('.puzzle-head').textContent), 'вторая задача');
        await клик('h5', 'f7');
        assert(/Решено/.test(экран().textContent), 'мат в один не решён');
        assert(задачник.состояние().рейтинг > послеОшибки, 'чистое решение не подняло рейтинг');
        equal(задачник.состояние().серия, 1);
        assert(экран().querySelector('a[href$="/training/tst01"]'), 'нет ссылки на lichess');
    });

    it('lichess без сети и без запаса — объяснение и «Попробовать снова»', async () => {
        задачник.задатьЗагрузку(async () => { throw new TypeError('Failed to fetch'); });
        await нажать('[data-action="задача-следующая"]');
        await дождаться(() => экран().querySelector('.empty-note'), 'сообщение без сети');
        assert(/Нет связи с lichess/.test(экран().textContent), экран().textContent);
        assert(экран().querySelector('[data-action="задача-следующая"]'), 'нет «Попробовать снова»');
        equal(немыеКнопки(), []);
    });

    it('свои ошибки: ход из партии, плохой ход — движок отвергает, лучший — решено', async () => {
        хранилище.стереть();
        хранилище.настроить({ глубина: 10 });
        задачник.стереть();
        сброситьЗадачи();
        const п = хранилище.сохранить(партияСРазбором());

        app.go('задачи');
        assert(/Задач из ваших партий: 1/.test(экран().textContent), экран().textContent);
        await нажать('[data-action="задачи-решать"][data-source="свои"]');
        await дождаться(() => экран().querySelector('.puzzle-card'), 'своя задача');
        assert(/Ход чёрных/.test(экран().textContent));
        assert(/Sf6/.test(экран().querySelector('.puzzle-card').textContent), 'не сказано, что было сыграно');

        await клик('g8', 'f6');
        assert(/сыгран в партии/.test(экран().querySelector('.puzzle-msg').textContent), 'ход из партии не узнан');
        await нажать('[data-action="задача-ещё"]');

        // a6 пропускает мат: движок обязан отвергнуть
        await клик('a7', 'a6');
        await дождаться(() => экран().querySelector('.puzzle-msg.bad'), 'вердикт движка', 30000);
        assert(/теряет/.test(экран().querySelector('.puzzle-msg').textContent), экран().querySelector('.puzzle-msg').textContent);

        await нажать('[data-action="задача-ещё"]');
        await клик('g7', 'g6');
        assert(/Решено/.test(экран().textContent), 'лучший ход не засчитан');
        assert(/Лучше было/.test(экран().textContent), 'нет лучшей линии');
        equal(задачник.состояние().свои[`${п.id}:6`].ящик, 0, 'после ошибки задача должна вернуться скоро');
        equal(немыеКнопки(), []);

        await нажать('[data-action="задача-в-разбор"]');
        await дождаться(() => app.route.name === 'разбор', 'разбор');
        assert(экран().querySelector('.mv-btn.on[data-ply="6"]'), 'разбор открыт не на 3…Sf6');

        // Задача решена и ушла на повтор — очередь пуста
        app.go('задачи', 'свои');
        await дождаться(() => экран().querySelector('.empty-note'), 'пустая очередь');
        assert(/вернётся через/.test(экран().textContent), экран().textContent);

        app.go('архив');
        задачник.задатьЗагрузку((...а) => fetch(...а));
        задачник.стереть();
        хранилище.стереть();
    });
});

describe('Задачи: найденное ревизией', () => {
    const клик = async (from, to) => {
        await нажать(`[data-square="${from}"]`);
        await нажать(`[data-square="${to}"]`);
    };
    const нетСети = async () => { throw new TypeError('Failed to fetch'); };
    const задача = (id, fen, решение) => ({
        id: `li:${id}`, источник: 'lichess', fen, последний: null, решение, рейтинг: 1500, темы: [],
        ссылка: `https://lichess.org/training/${id}`, тема: 'mix', сложность: 'normal'
    });
    const ПРЕВРАЩЕНИЕ = задача('promo', '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', ['e7e8q']);

    it('выбор превращения не переживает «Показать решение»', async () => {
        хранилище.стереть();
        задачник.стереть();
        сброситьЗадачи();
        задачник.задатьЗагрузку(нетСети);
        задачник.настроить({ запас: [ПРЕВРАЩЕНИЕ, изLichess(МАТ_В_ОДИН)] });

        app.go('задачи');
        await нажать('[data-action="задачи-решать"][data-source="lichess"]');
        await дождаться(() => экран().querySelector('.puzzle-card'), 'задача на превращение');
        await клик('e7', 'e8');
        assert(экран().querySelector('.promo'), 'выбор превращения не открылся');

        await нажать('[data-action="задача-решение"]');
        assert(!экран().querySelector('.promo'), 'выбор превращения остался на решённой задаче');
    });

    it('нетронутая задача ждёт возвращения из меню; другая тема — задача уходит в запас', async () => {
        await нажать('[data-action="задача-следующая"]');
        await дождаться(() => /задача 800/.test(экран().querySelector('.puzzle-head')?.textContent || ''), 'вторая задача');

        app.go('задачи');
        await нажать('[data-action="задачи-решать"][data-source="lichess"]');
        await дождаться(() => экран().querySelector('.puzzle-card') || экран().querySelector('.empty-note'), 'после возвращения');
        assert(/задача 800/.test(экран().querySelector('.puzzle-head')?.textContent || ''),
            `нетронутая задача заменена при возвращении из меню: ${экран().textContent.slice(0, 160)}`);

        // Тема сменилась — задача возвращается в запас и приходит с пометкой
        app.go('задачи');
        задачник.настроить({ тема: 'fork' });
        await нажать('[data-action="задачи-решать"][data-source="lichess"]');
        await дождаться(() => экран().querySelector('.puzzle-card') || экран().querySelector('.empty-note'), 'задача из запаса');
        assert(экран().querySelector('.puzzle-card'), `задача пропала: ${экран().textContent.slice(0, 200)}`);
        assert(/из запаса/.test(экран().textContent), 'нет пометки, что задача из запаса другой темы');
        задачник.настроить({ тема: 'mix' });
    });

    it('подсказка: после ответа соперника не говорит о выделенной фигуре, которой нет', async () => {
        задачник.стереть();
        сброситьЗадачи();
        задачник.настроить({ запас: [изLichess(МАТ_В_ДВА)] });

        app.go('задачи');
        await нажать('[data-action="задачи-решать"][data-source="lichess"]');
        await дождаться(() => экран().querySelector('.puzzle-card'), 'мат в два');
        await нажать('[data-action="задача-подсказка"]');
        assert(/выделенная/.test(экран().textContent), 'подсказка не сказала о фигуре');
        await клик('g3', 'g6');
        await дождаться(() => /Продолжайте/.test(экран().textContent), 'ответ соперника', 3000);
        assert(!/Ходит выделенная/.test(экран().textContent) || экран().querySelector('.board .hl-sel'), 'текст подсказки без выделенной фигуры');
    });

    it('пропущенная своя задача — единственная — показывается снова, а не «выучены»', async () => {
        хранилище.стереть();
        хранилище.настроить({ глубина: 10 });
        задачник.стереть();
        сброситьЗадачи();
        хранилище.сохранить(партияСРазбором());

        app.go('задачи', 'свои');
        await дождаться(() => экран().querySelector('.puzzle-card'), 'своя задача');
        await нажать('[data-action="задача-следующая"]');
        await дождаться(() => экран().querySelector('.puzzle-card') || экран().querySelector('.empty-note'), 'после пропуска');
        assert(экран().querySelector('.puzzle-card'), `вместо задачи: ${экран().querySelector('.empty-note')?.textContent}`);
    });

    it('пока движок проверяет ход, на доске нет красного крестика', async () => {
        await клик('a7', 'a6');
        if (/проверяет/.test(экран().querySelector('.puzzle-msg')?.textContent || '')) {
            assert(!экран().querySelector('.board .badge-зевок'), 'крестик до вердикта движка');
        }
        await дождаться(() => экран().querySelector('.puzzle-msg.bad'), 'вердикт', 30000);
        assert(экран().querySelector('.board .badge-зевок'), 'после вердикта крестика нет');

        app.go('архив');
        задачник.задатьЗагрузку((...а) => fetch(...а));
        задачник.стереть();
        хранилище.стереть();
    });
});
