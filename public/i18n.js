// Interface languages: Russian (the source text), Ukrainian and English.
// The panel and the server write their texts in Russian; this file swaps them for the chosen language
// as they appear on screen, so the rest of the code stays as it is. The same file is loaded by the
// desktop app (desktop/main.mjs) for its dialogs and Windows notifications.
// A new text in Russian that is missing here simply shows in Russian: add a row [ru, uk, en].
(function () {
  const ROWS = [
    // ---------- Navigation and common ----------
    ["ИИ-ассистент", "ШІ-асистент", "AI assistant"],
    ["для WhatsApp", "для WhatsApp", "for WhatsApp"],
    ["Диалоги", "Діалоги", "Chats"],
    ["Номера WhatsApp", "Номери WhatsApp", "WhatsApp numbers"],
    ["Номера", "Номери", "Numbers"],
    ["Настройки ИИ сохранены", "Налаштування ШІ збережено", "AI settings saved"],
    ["Настройки ИИ", "Налаштування ШІ", "AI settings"],
    ["База знаний", "База знань", "Knowledge base"],
    ["Статистика", "Статистика", "Statistics"],
    ["Журнал скопирован", "Журнал скопійовано", "Log copied"],
    ["Журнал", "Журнал", "Log"],
    ["О программе", "Про програму", "About"],
    ["Тема: как в системе", "Тема: як у системі", "Theme: system"],
    ["Тема: светлая", "Тема: світла", "Theme: light"],
    ["Тема: тёмная", "Тема: темна", "Theme: dark"],
    ["(нажмите, чтобы сменить)", "(натисніть, щоб змінити)", "(click to change)"],
    ["Тема", "Тема", "Theme"],
    ["Перезапустить и обновить", "Перезапустити й оновити", "Restart and update"],
    ["Отмена", "Скасувати", "Cancel"],
    ["Загрузка…", "Завантаження…", "Loading…"],
    ["Сохранено", "Збережено", "Saved"],
    ["Сохранить", "Зберегти", "Save"],
    ["Удалить", "Видалити", "Delete"],
    ["Добавить", "Додати", "Add"],
    ["Проверить", "Перевірити", "Test"],
    ["Обновить", "Оновити", "Refresh"],
    ["Сбросить", "Скинути", "Reset"],
    ["Скопировать", "Копіювати", "Copy"],
    ["Не удалось скопировать", "Не вдалося скопіювати", "Could not copy"],
    ["Перейти без сохранения?", "Перейти без збереження?", "Leave without saving?"],
    ["Перейти", "Перейти", "Leave"],
    ["Изменения в этом файле пропадут.", "Зміни в цьому файлі буде втрачено.", "Changes to this file will be lost."],
    ["Есть несохранённые изменения", "Є незбережені зміни", "There are unsaved changes"],
    ["Ничего не найдено", "Нічого не знайдено", "Nothing found"],
    ["Сегодня", "Сьогодні", "Today"],
    ["Вчера", "Вчора", "Yesterday"],
    ["Ошибка:", "Помилка:", "Error:"],
    ["Не удалось:", "Не вдалося:", "Failed:"],
    ["Ошибка", "Помилка", "Error"],
    ["Да", "Так", "Yes"],
    ["Язык: русский", "Мова: російська", "Language: Russian"],
    ["Язык: украинский", "Мова: українська", "Language: Ukrainian"],
    ["Язык: английский", "Мова: англійська", "Language: English"],

    // ---------- Status ----------
    ["WhatsApp: подключено", "WhatsApp: підключено", "WhatsApp: connected"],
    ["ИИ: готов", "ШІ: готовий", "AI: ready"],
    ["ИИ: нет ключа", "ШІ: немає ключа", "AI: no key"],
    ["ИИ готов", "ШІ готовий", "AI ready"],
    ["ИИ нет ключа", "ШІ: немає ключа", "AI: no key"],
    ["Остановлен", "Зупинено", "Stopped"],
    ["Запуск…", "Запуск…", "Starting…"],
    ["Ждёт QR-код", "Чекає QR-код", "Waiting for QR code"],
    ["Подключён", "Підключено", "Connected"],
    ["Переподключение…", "Перепідключення…", "Reconnecting…"],
    ["Вышли из аккаунта", "Вийшли з акаунта", "Logged out"],
    ["Официальный API", "Офіційний API", "Official API"],
    ["Тестовый режим", "Тестовий режим", "Test mode"],

    // ---------- Chats ----------
    ["Чаты", "Чати", "Chats"],
    ["Выбрать", "Вибрати", "Select"],
    ["Поиск", "Пошук", "Search"],
    ["Все события", "Усі події", "All events"],
    ["Все уровни", "Усі рівні", "All levels"],
    ["Все", "Усі", "All"],
    ["Ждут ответа", "Чекають відповіді", "Waiting"],
    ["У оператора", "В оператора", "With operator"],
    ["Отметьте диалоги", "Позначте діалоги", "Pick chats"],
    ["Выбрано:", "Вибрано:", "Selected:"],
    ["Выберите диалог слева", "Виберіть діалог ліворуч", "Pick a chat on the left"],
    ["Пока нет диалогов.", "Поки немає діалогів.", "No chats yet."],
    ["Они появятся, когда клиенты напишут на подключённый номер.", "Вони з’являться, коли клієнти напишуть на підключений номер.", "They appear when customers write to a connected number."],
    ["Ждёт ответа оператора", "Чекає відповіді оператора", "Waiting for the operator"],
    ["Нужно внимание оператора", "Потрібна увага оператора", "Needs the operator"],
    ["Удалить диалоги", "Видалити діалоги", "Delete chats"],
    ["Удалить диалог?", "Видалити діалог?", "Delete this chat?"],
    ["Удалить диалог", "Видалити діалог", "Delete chat"],
    ["Удалено диалогов:", "Видалено діалогів:", "Chats deleted:"],
    ["Диалог удалён", "Діалог видалено", "Chat deleted"],
    ["Переписка будет удалена из программы без возможности восстановления. У клиентов в WhatsApp сообщения останутся. Если клиент напишет снова, диалог начнётся заново.", "Листування буде видалено з програми без можливості відновлення. У клієнтів у WhatsApp повідомлення залишаться. Якщо клієнт напише знову, діалог почнеться заново.", "The conversation will be deleted from the app for good. Customers keep their messages in WhatsApp. If a customer writes again, a new chat starts."],
    ["будет удалена из программы без возможности восстановления. У клиента в WhatsApp сообщения останутся.", "буде видалено з програми без можливості відновлення. У клієнта у WhatsApp повідомлення залишаться.", "will be deleted from the app for good. The customer keeps the messages in WhatsApp."],
    ["Переписка с", "Листування з", "The conversation with"],
    ["бот на связи", "бот на зв’язку", "bot is answering"],
    ["оператор на связи", "оператор на зв’язку", "operator is answering"],
    ["номер скрыт WhatsApp", "номер приховано WhatsApp", "number hidden by WhatsApp"],
    ["Отвечает бот", "Відповідає бот", "Bot answers"],
    ["Отвечаете вы", "Відповідаєте ви", "You answer"],
    ["Взять диалог", "Взяти діалог", "Take over"],
    ["Вернуть боту", "Повернути боту", "Back to bot"],
    ["Сообщений пока нет", "Повідомлень поки немає", "No messages yet"],
    ["Сообщение удалено", "Повідомлення видалено", "Message deleted"],
    ["Сообщение клиенту", "Повідомлення клієнту", "Message to the customer"],
    ["Отправить (Enter)", "Надіслати (Enter)", "Send (Enter)"],
    ["Бот отвечает сам. Если ответите вы, бот замолчит здесь на час.", "Бот відповідає сам. Якщо відповісте ви, бот замовкне тут на годину.", "The bot answers by itself. If you reply, the bot stays quiet here for an hour."],
    ["Диалог у вас. «Вернуть боту» — и бот продолжит.", "Діалог у вас. «Повернути боту» — і бот продовжить.", "The chat is yours. Press “Back to bot” and the bot carries on."],
    ["Диалог у вас. Бот в этом чате молчит.", "Діалог у вас. Бот у цьому чаті мовчить.", "The chat is yours. The bot is quiet here."],
    ["Диалог возвращён боту", "Діалог повернуто боту", "Chat handed back to the bot"],
    ["Оператор взял диалог", "Оператор узяв діалог", "The operator took the chat"],
    ["новая строка.", "новий рядок.", "new line."],
    ["отправить,", "надіслати,", "to send,"],
    ["Ответить ботом на это сообщение", "Відповісти ботом на це повідомлення", "Let the bot answer this message"],
    ["Ответить ботом", "Відповісти ботом", "Bot reply"],
    ["Бот ответит на", "Бот відповість на", "The bot will answer"],
    ["Ответ уйдёт клиенту цитатой на это сообщение. Подсказку клиент не увидит.", "Відповідь піде клієнту цитатою на це повідомлення. Підказку клієнт не побачить.", "The reply goes to the customer quoting this message. The customer never sees your hint."],
    ["Подсказка боту, необязательно: например, «предложи доставку завтра»", "Підказка боту, необов’язково: наприклад, «запропонуй доставку завтра»", "Hint for the bot, optional: e.g. “offer delivery tomorrow”"],
    ["· по указанию", "· за вказівкою", "· on request"],
    ["Бот пишет…", "Бот пише…", "The bot is typing…"],
    ["Бот ответил клиенту", "Бот відповів клієнту", "The bot answered the customer"],
    ["Бот не ответил:", "Бот не відповів:", "The bot did not answer:"],
    ["Не отправлено:", "Не надіслано:", "Not sent:"],
    ["Лимит исчерпан: новые сообщения ждут оператора до полуночи.", "Ліміт вичерпано: нові повідомлення чекають оператора до півночі.", "Limit reached: new messages wait for the operator until midnight."],
    ["Ассистент", "Асистент", "Assistant"],
    ["Клиент просит человека", "Клієнт просить людину", "The customer asks for a person"],
    ["Передано оператору:", "Передано оператору:", "Handed to the operator:"],
    ["Передано оператору", "Передано оператору", "Handed to the operator"],
    ["без причины", "без причини", "no reason given"],
    ["Бот передал диалог", "Бот передав діалог", "The bot handed over the chat"],
    ["Клиент", "Клієнт", "Customer"],
    ["Оператор ·", "Оператор ·", "Operator ·"],
    ["Оператор", "Оператор", "Operator"],
    ["Бот", "Бот", "Bot"],

    // ---------- Numbers ----------
    ["Подключите номер по QR-коду, как WhatsApp Web. Бот отвечает только тем, кто написал первым.", "Підключіть номер за QR-кодом, як WhatsApp Web. Бот відповідає лише тим, хто написав першим.", "Connect a number with a QR code, like WhatsApp Web. The bot only answers people who wrote first."],
    ["Подключение через официальный API партнёра.", "Підключення через офіційний API партнера.", "Connected through a partner’s official API."],
    ["Номер не привязан", "Номер не прив’язано", "No number linked"],
    ["Откройте WhatsApp на телефоне с этим номером", "Відкрийте WhatsApp на телефоні з цим номером", "Open WhatsApp on the phone with this number"],
    ["Настройки → Связанные устройства", "Налаштування → Пов’язані пристрої", "Settings → Linked devices"],
    ["Привязка устройства → наведите камеру на код", "Прив’язати пристрій → наведіть камеру на код", "Link a device → point the camera at the code"],
    ["Ответов бота сегодня", "Відповідей бота сьогодні", "Bot replies today"],
    ["Лимит ответов в день (0 — без лимита)", "Ліміт відповідей на день (0 — без ліміту)", "Replies per day (0 = no limit)"],
    ["Лимит сохранён", "Ліміт збережено", "Limit saved"],
    ["Отвязать номер?", "Відв’язати номер?", "Unlink the number?"],
    ["Отвязать", "Відв’язати", "Unlink"],
    ["Удалить номер", "Видалити номер", "Delete number"],
    ["Удалить и диалоги этого номера", "Видалити й діалоги цього номера", "Also delete this number’s chats"],
    ["Номер и диалоги удалены", "Номер і діалоги видалено", "Number and chats deleted"],
    ["Номер удалён", "Номер видалено", "Number deleted"],
    ["Номер добавлен. Отсканируйте QR-код", "Номер додано. Відскануйте QR-код", "Number added. Scan the QR code"],
    ["Добавить номер", "Додати номер", "Add number"],
    ["Название, например «Поддержка 2»", "Назва, наприклад «Підтримка 2»", "Name, e.g. “Support 2”"],
    ["У каждого номера свой QR-код, лимит и, при желании, своя база знаний.", "У кожного номера свій QR-код, ліміт і, за бажанням, своя база знань.", "Each number has its own QR code, limit and, if you like, its own knowledge base."],
    ["Бот перестанет отвечать с этого номера. Чтобы вернуть, снова отсканируйте QR-код.", "Бот перестане відповідати з цього номера. Щоб повернути, знову відскануйте QR-код.", "The bot stops answering from this number. To bring it back, scan the QR code again."],
    ["Программа выйдет из WhatsApp на этом номере и удалит данные входа. Чтобы подключить номер снова, нужно будет заново отсканировать QR-код.", "Програма вийде з WhatsApp на цьому номері й видалить дані входу. Щоб підключити номер знову, треба буде заново відсканувати QR-код.", "The app signs out of WhatsApp on this number and deletes its sign-in data. To connect it again you will need to scan the QR code again."],
    ["Режим QR неофициальный: WhatsApp может заблокировать номер.", "Режим QR неофіційний: WhatsApp може заблокувати номер.", "QR mode is unofficial: WhatsApp may block the number."],
    ["Правила работы бота", "Правила роботи бота", "How the bot behaves"],
    ["Отвечает только тем, кто написал первым. Рассылок нет.", "Відповідає лише тим, хто написав першим. Розсилок немає.", "Only answers people who wrote first. No mass messages."],
    ["Не больше заданного лимита ответов в день на номер.", "Не більше заданого ліміту відповідей на день на номер.", "No more than the set number of replies per day per number."],
    ["Сложные вопросы и просьбы позвать человека передаёт оператору.", "Складні питання й прохання покликати людину передає оператору.", "Hands hard questions and requests for a person to the operator."],
    ["Если клиент всерьёз спросит, человек ли с ним говорит, честно скажет, что он виртуальный ассистент.", "Якщо клієнт усерйоз запитає, чи з ним говорить людина, чесно скаже, що він віртуальний асистент.", "If a customer seriously asks whether they are talking to a person, it honestly says it is a virtual assistant."],
    ["Надёжность", "Надійність", "Reliability"],
    ["При потере связи программа переподключается сама, без остановки.", "У разі втрати зв’язку програма перепідключається сама, без зупинки.", "If the connection drops, the app reconnects by itself."],
    ["Сессия каждого номера сохраняется в резервную копию. Если файл повредится, номер восстановится без нового QR-кода.", "Сесія кожного номера зберігається в резервну копію. Якщо файл пошкодиться, номер відновиться без нового QR-коду.", "Each number’s session is backed up. If the file gets damaged, the number is restored without a new QR code."],
    ["Пока программа открыта, компьютер не уходит в сон: связь с WhatsApp не рвётся.", "Поки програма відкрита, комп’ютер не засинає: зв’язок із WhatsApp не обривається.", "While the app is open the computer does not sleep, so WhatsApp stays connected."],
    ["Если номер отключился или требует QR-кода, Windows покажет уведомление, а запись появится в «Журнале».", "Якщо номер відключився або потребує QR-коду, Windows покаже сповіщення, а запис з’явиться в «Журналі».", "If a number disconnects or needs a QR code, Windows shows a notification and the Log gets an entry."],
    ["Только для «", "Лише для «", "Only for “"],
    ["QR-код", "QR-код", "QR code"],

    // ---------- AI settings ----------
    ["Выберите, какой ИИ будет отвечать клиентам. Ключ хранится только на этом компьютере.", "Виберіть, який ШІ відповідатиме клієнтам. Ключ зберігається лише на цьому комп’ютері.", "Choose which AI answers your customers. The key stays on this computer only."],
    ["Включён тестовый режим ИИ (AI_MOCK=true): настоящие запросы не отправляются.", "Увімкнено тестовий режим ШІ (AI_MOCK=true): справжні запити не надсилаються.", "AI test mode is on (AI_MOCK=true): no real requests are sent."],
    ["Anthropic, лучшее качество", "Anthropic, найкраща якість", "Anthropic, best quality"],
    ["на этом компьютере", "на цьому комп’ютері", "on this computer"],
    ["модели с пометкой :free", "моделі з позначкою :free", "models marked :free"],
    ["бесплатный тариф", "безкоштовний тариф", "free tier"],
    ["Другой сервис", "Інший сервіс", "Another service"],
    ["API в формате OpenAI", "API у форматі OpenAI", "OpenAI-compatible API"],
    ["Бесплатно", "Безкоштовно", "Free"],
    ["Адрес API", "Адреса API", "API address"],
    ["Ключ API", "Ключ API", "API key"],
    ["Вставьте ключ", "Вставте ключ", "Paste the key"],
    ["Ключ сохранён. Введите новый, чтобы заменить", "Ключ збережено. Введіть новий, щоб замінити", "Key saved. Enter a new one to replace it"],
    ["Модель", "Модель", "Model"],
    ["Название модели", "Назва моделі", "Model name"],
    ["Запросить список моделей у сервиса", "Запросити список моделей у сервісу", "Ask the service for its models"],
    ["Запрашиваем список моделей…", "Запитуємо список моделей…", "Loading the model list…"],
    ["Введите ключ, чтобы увидеть доступные модели", "Введіть ключ, щоб побачити доступні моделі", "Enter a key to see the available models"],
    ["Другая модель (ввести вручную)…", "Інша модель (ввести вручну)…", "Another model (type it in)…"],
    ["Сервис не вернул ни одной модели. Впишите название вручную.", "Сервіс не повернув жодної моделі. Впишіть назву вручну.", "The service returned no models. Type the name in."],
    ["Список не получен.", "Список не отримано.", "Could not get the list."],
    ["Доступно моделей:", "Доступно моделей:", "Models available:"],
    ["(показаны только бесплатные)", "(показано лише безкоштовні)", "(free ones only)"],
    ["(рекомендуем)", "(рекомендуємо)", "(recommended)"],
    ["(бесплатно)", "(безкоштовно)", "(free)"],
    ["недоступна для этого ключа, выбрана", "недоступна для цього ключа, вибрано", "is not available for this key; picked"],
    [". Нажмите «Сохранить».", ". Натисніть «Зберегти».", ". Press Save."],
    ["Сейчас:", "Зараз:", "Now:"],
    [", ключ сохранён", ", ключ збережено", ", key saved"],
    [", ключ не задан", ", ключа немає", ", no key"],
    ["Сохраняем и проверяем…", "Зберігаємо й перевіряємо…", "Saving and testing…"],
    ["Проверяем…", "Перевіряємо…", "Testing…"],
    ["Работает, ответ за", "Працює, відповідь за", "Works, answered in"],
    ["Не работает", "Не працює", "Not working"],
    ["Ключ: console.anthropic.com → API Keys", "Ключ: console.anthropic.com → API Keys", "Key: console.anthropic.com → API Keys"],
    ["Ключ: console.groq.com/keys", "Ключ: console.groq.com/keys", "Key: console.groq.com/keys"],
    ["Ключ: openrouter.ai/keys. Бесплатные модели: openrouter.ai/models?q=free", "Ключ: openrouter.ai/keys. Безкоштовні моделі: openrouter.ai/models?q=free", "Key: openrouter.ai/keys. Free models: openrouter.ai/models?q=free"],
    ["Ключ: aistudio.google.com → Get API key. После ввода ключа список моделей подгрузится сам. С российских IP недоступен.", "Ключ: aistudio.google.com → Get API key. Після введення ключа список моделей завантажиться сам. З російських IP недоступний.", "Key: aistudio.google.com → Get API key. The model list loads once the key is in. Not available from Russian IPs."],
    ["Установите ollama.com, затем в терминале: ollama pull qwen3:8b. Ключ не нужен, нужен компьютер от 16 ГБ памяти.", "Встановіть ollama.com, потім у терміналі: ollama pull qwen3:8b. Ключ не потрібен, потрібен комп’ютер від 16 ГБ пам’яті.", "Install ollama.com, then run in a terminal: ollama pull qwen3:8b. No key needed, but the computer needs 16 GB of memory."],
    ["Любой сервис с методом /chat/completions.", "Будь-який сервіс із методом /chat/completions.", "Any service with a /chat/completions endpoint."],
    ["Не нужен", "Не потрібен", "Not needed"],
    ["Скорость ответа", "Швидкість відповіді", "Reply speed"],
    ["Пауза перед ответом:", "Пауза перед відповіддю:", "Pause before replying:"],
    ["Пауза перед ответом", "Пауза перед відповіддю", "Pause before replying"],
    ["Сразу", "Одразу", "None"],
    ["Бот отвечает сразу на каждое сообщение. Если клиент пишет несколькими сообщениями подряд, ответов может быть несколько, а мгновенные ответы выглядят для WhatsApp менее естественно.", "Бот відповідає одразу на кожне повідомлення. Якщо клієнт пише кількома повідомленнями поспіль, відповідей може бути кілька, а миттєві відповіді виглядають для WhatsApp менш природно.", "The bot replies to every message at once. If a customer sends several messages in a row there may be several replies, and instant replies look less natural to WhatsApp."],
    ["Бот отвечает сразу", "Бот відповідає одразу", "The bot replies at once"],
    ["Бот ждёт", "Бот чекає", "The bot waits"],
    ["с, не допишет ли клиент ещё, и отвечает на всё одним сообщением. Ко времени паузы добавляется время, за которое ИИ готовит ответ.", "с, чи не допише клієнт ще, і відповідає на все одним повідомленням. До часу паузи додається час, за який ШІ готує відповідь.", "s in case the customer is still typing, then answers everything in one message. The AI’s own thinking time comes on top of the pause."],
    ["Быстрый режим ИИ включён", "Швидкий режим ШІ увімкнено", "Fast AI mode on"],
    ["Быстрый режим ИИ выключен", "Швидкий режим ШІ вимкнено", "Fast AI mode off"],
    ["Быстрый режим ИИ", "Швидкий режим ШІ", "Fast AI mode"],
    ["Модель отвечает без долгих «размышлений». Для Gemini ответ приходит заметно быстрее, качество для вопросов поддержки почти не меняется. Если Gemini перегружен, программа сразу переходит на облегчённую модель, без ожидания.", "Модель відповідає без довгих «роздумів». Для Gemini відповідь приходить помітно швидше, якість для питань підтримки майже не змінюється. Якщо Gemini перевантажений, програма одразу переходить на полегшену модель, без очікування.", "The model answers without long “thinking”. With Gemini replies come noticeably faster and quality for support questions barely changes. If Gemini is overloaded, the app switches to a lighter model right away."],

    // ---------- Knowledge base ----------
    ["Всё, что бот знает о вашей работе: кто вы, как зовут ассистента, цены, график, ответы на частые вопросы. Изменения действуют сразу.", "Усе, що бот знає про вашу роботу: хто ви, як звати асистента, ціни, графік, відповіді на часті питання. Зміни діють одразу.", "Everything the bot knows about your business: who you are, the assistant’s name, prices, hours, answers to common questions. Changes apply at once."],
    ["Ассистент и тон", "Асистент і тон", "Assistant and tone"],
    ["Частые вопросы", "Часті питання", "FAQ"],
    ["Заметки", "Нотатки", "Notes"],
    ["Общие файлы действуют для всех номеров, файлы номера только для него.", "Спільні файли діють для всіх номерів, файли номера лише для нього.", "Shared files apply to every number; a number’s files only to that number."],

    // ---------- Statistics ----------
    ["Диалогов всего", "Діалогів усього", "Chats in total"],
    ["Запросов к ИИ", "Запитів до ШІ", "AI requests"],
    ["Среднее время ответа ИИ", "Середній час відповіді ШІ", "Average AI reply time"],
    ["Ошибок ИИ", "Помилок ШІ", "AI errors"],
    ["95% ответов ИИ быстрее, чем", "95% відповідей ШІ швидші, ніж", "95% of AI replies are faster than"],
    ["Отказов из-за лимита ИИ-сервиса (429)", "Відмов через ліміт ШІ-сервісу (429)", "Refusals due to the AI service’s limit (429)"],
    ["Токенов на входе / на выходе", "Токенів на вході / на виході", "Tokens in / out"],
    ["Ответы считаются с полуночи, запросы к ИИ с момента запуска программы.", "Відповіді рахуються з півночі, запити до ШІ з моменту запуску програми.", "Replies are counted from midnight, AI requests since the app started."],
    ["Сбросить счётчики ИИ", "Скинути лічильники ШІ", "Reset AI counters"],
    ["Счётчики сброшены", "Лічильники скинуто", "Counters reset"],
    ["Лимиты", "Ліміти", "Limits"],
    ["Сообщения", "Повідомлення", "Messages"],
    ["Программа", "Програма", "App"],

    // ---------- Log ----------
    ["Что делает программа: подключение номеров, входящие и ответы, работа ИИ, ошибки и обновления. Тексты переписки сюда не пишутся, номера клиентов скрыты, поэтому журнал можно спокойно отправить, если нужна помощь.", "Що робить програма: підключення номерів, вхідні й відповіді, робота ШІ, помилки й оновлення. Тексти листування сюди не пишуться, номери клієнтів приховано, тому журнал можна спокійно надіслати, якщо потрібна допомога.", "What the app does: numbers connecting, incoming messages and replies, the AI, errors and updates. Message texts are never written here and customer numbers are masked, so the log is safe to send when you need help."],
    ["Предупреждения и ошибки", "Попередження й помилки", "Warnings and errors"],
    ["Только ошибки", "Лише помилки", "Errors only"],
    ["Подробно", "Детально", "Detailed"],
    ["Системные", "Системні", "System"],
    ["Скачать за 3 дня", "Завантажити за 3 дні", "Download last 3 days"],
    ["Открыть папку", "Відкрити папку", "Open folder"],
    ["Папка журнала открыта", "Папку журналу відкрито", "Log folder opened"],
    ["Записей пока нет", "Записів поки немає", "No entries yet"],
    ["Файлы журнала хранятся 14 дней в папке программы (data\\logs).", "Файли журналу зберігаються 14 днів у папці програми (data\\logs).", "Log files are kept for 14 days in the app folder (data\\logs)."],

    // ---------- About ----------
    ["ИИ-ассистент для WhatsApp: отвечает клиентам, которые написали вам, и передаёт сложные вопросы оператору.", "ШІ-асистент для WhatsApp: відповідає клієнтам, які написали вам, і передає складні питання оператору.", "AI assistant for WhatsApp: answers customers who wrote to you and hands hard questions to an operator."],
    ["Версия", "Версія", "Version"],
    ["Обновления", "Оновлення", "Updates"],
    ["Проверить обновления", "Перевірити оновлення", "Check for updates"],
    ["Проверяем наличие новой версии…", "Перевіряємо наявність нової версії…", "Checking for a new version…"],
    ["Проверка ещё не выполнялась", "Перевірку ще не виконували", "Not checked yet"],
    ["Последняя проверка:", "Остання перевірка:", "Last checked:"],
    ["У вас последняя версия", "У вас остання версія", "You have the latest version"],
    ["Скачиваем новую версию…", "Завантажуємо нову версію…", "Downloading the new version…"],
    ["Новая версия скачана и готова к установке", "Нову версію завантажено, вона готова до встановлення", "The new version is downloaded and ready to install"],
    ["Доступна новая версия", "Доступна нова версія", "A new version is available:"],
    [". Обновление займёт около минуты.", ". Оновлення займе близько хвилини.", ". Updating takes about a minute."],
    ["Устанавливаем обновление…", "Встановлюємо оновлення…", "Installing the update…"],
    ["Установить обновление?", "Встановити оновлення?", "Install the update?"],
    ["Программа закроется, обновится и запустится снова. Пока она перезапускается, бот не отвечает клиентам (около минуты).", "Програма закриється, оновиться й запуститься знову. Поки вона перезапускається, бот не відповідає клієнтам (близько хвилини).", "The app closes, updates and starts again. While it restarts the bot does not answer customers (about a minute)."],
    ["Не удалось проверить обновления", "Не вдалося перевірити оновлення", "Could not check for updates"],
    ["Запущено не из установщика: обновления отключены", "Запущено не з інсталятора: оновлення вимкнено", "Not run from the installer: updates are off"],
    ["Запущено как сервер, без установщика. Чтобы обновить, скачайте новую версию из репозитория и перезапустите.", "Запущено як сервер, без інсталятора. Щоб оновити, завантажте нову версію з репозиторію й перезапустіть.", "Running as a server, without the installer. To update, download the new version from the repository and restart."],
    ["Программа сама проверяет обновления при запуске и каждые 4 часа и скачивает их в фоне. Установка происходит после вашего подтверждения или при следующем закрытии программы. Номера, ключи и переписка при обновлении сохраняются.", "Програма сама перевіряє оновлення під час запуску й кожні 4 години та завантажує їх у фоні. Встановлення відбувається після вашого підтвердження або під час наступного закриття програми. Номери, ключі й листування під час оновлення зберігаються.", "The app checks for updates at start and every 4 hours and downloads them in the background. They install when you confirm or the next time the app closes. Numbers, keys and chats are kept."],
    ["Запускать вместе с Windows (в свёрнутом виде)", "Запускати разом із Windows (згорнутою)", "Start with Windows (minimized)"],
    ["Автозапуск включён", "Автозапуск увімкнено", "Start with Windows: on"],
    ["Автозапуск выключен", "Автозапуск вимкнено", "Start with Windows: off"],
    ["Масштаб интерфейса", "Масштаб інтерфейсу", "Interface size"],
    ["Масштаб", "Масштаб", "Zoom"],
    ["Мельче (Ctrl −)", "Дрібніше (Ctrl −)", "Smaller (Ctrl −)"],
    ["Крупнее (Ctrl +)", "Більше (Ctrl +)", "Larger (Ctrl +)"],
    ["Можно менять и с клавиатуры:", "Можна змінювати й з клавіатури:", "Keyboard works too:"],
    ["крупнее,", "більше,", "larger,"],
    ["мельче,", "дрібніше,", "smaller,"],
    ["обычный размер. Или", "звичайний розмір. Або", "normal size. Or"],
    ["+ колесо мыши.", "+ коліщатко миші.", "+ mouse wheel."],

    // ---------- Server and log messages ----------
    ["Входящее от", "Вхідне від", "Incoming from"],
    [", пришедшее пока программа была выключена: ждёт оператора, номер «", ", що надійшло, поки програма була вимкнена: чекає оператора, номер «", ", received while the app was off: waits for the operator, number “"],
    ["симв.), номер «", "симв.), номер «", "chars), number “"],
    [": диалог у оператора, бот молчит", ": діалог в оператора, бот мовчить", ": the operator has the chat, the bot is quiet"],
    [": оператор взял диалог, пока ИИ думал; ответ не отправлен", ": оператор узяв діалог, поки ШІ думав; відповідь не надіслано", ": the operator took the chat while the AI was thinking; reply not sent"],
    [": диалог возвращён боту, отвечаем на последнее сообщение клиента", ": діалог повернуто боту, відповідаємо на останнє повідомлення клієнта", ": chat handed back to the bot, answering the customer’s last message"],
    ["Дневной лимит ответов бота", "Денний ліміт відповідей бота", "The bot’s daily reply limit"],
    [") исчерпан, клиент ждёт оператора", ") вичерпано, клієнт чекає оператора", ") is used up; the customer waits for the operator"],
    [") исчерпан", ") вичерпано", ") is used up"],
    ["» исчерпан:", "» вичерпано:", "” is used up:"],
    ["на номере «", "на номері «", "on number “"],
    ["ждёт оператора", "чекає оператора", "waits for the operator"],
    ["Ответ ИИ для", "Відповідь ШІ для", "AI reply for"],
    [", с передачей оператору", ", з передачею оператору", ", handed to the operator"],
    ["Ответ бота отправлен", "Відповідь бота надіслано", "Bot reply sent to"],
    ["за сегодня", "за сьогодні", "today"],
    ["Не удалось ответить", "Не вдалося відповісти", "Could not reply to"],
    ["Ошибка отправки:", "Помилка надсилання:", "Sending failed:"],
    ["Сбой обработки", "Збій обробки", "Processing failed for"],
    ["Оператор ответил", "Оператор відповів", "The operator replied to"],
    ["Клиент ещё не писал в этот чат", "Клієнт ще не писав у цей чат", "The customer has not written in this chat yet"],
    ["Диалог не найден", "Діалог не знайдено", "Chat not found"],
    ["Можно выбрать только сообщение клиента из этого диалога", "Можна вибрати лише повідомлення клієнта з цього діалогу", "Only a customer message from this chat can be picked"],
    ["Бот уже готовит ответ в этом чате, подождите пару секунд", "Бот уже готує відповідь у цьому чаті, зачекайте кілька секунд", "The bot is already preparing a reply in this chat, wait a few seconds"],
    ["Нечего отвечать", "Нічого відповідати", "Nothing to answer"],
    ["Бот ответил", "Бот відповів", "The bot answered"],
    ["на выбранное сообщение по указанию оператора", "на вибране повідомлення за вказівкою оператора", "the picked message at the operator’s request"],
    ["(с подсказкой)", "(з підказкою)", "(with a hint)"],
    ["Диалоги удалённого номера «", "Діалоги видаленого номера «", "Chats of the deleted number “"],
    [") перенесены на номер «", ") перенесено на номер «", ") moved to number “"],
    ["Ошибка ИИ", "Помилка ШІ", "AI error"],
    ["Получен список моделей:", "Отримано список моделей:", "Model list received:"],
    [", рекомендуем", ", рекомендуємо", ", recommended"],
    ["ИИ вернул неполный ответ:", "ШІ повернув неповну відповідь:", "The AI returned an incomplete reply:"],
    ["ИИ вернул пустой ответ", "ШІ повернув порожню відповідь", "The AI returned an empty reply"],
    ["ИИ не ответил за", "ШІ не відповів за", "The AI did not answer within"],
    ["Ключ не подошёл. Проверьте, что он скопирован полностью и выдан именно этим сервисом.", "Ключ не підійшов. Перевірте, що його скопійовано повністю і видано саме цим сервісом.", "The key did not work. Check that it was copied in full and issued by this service."],
    ["Модель отказалась отвечать на запрос", "Модель відмовилася відповідати на запит", "The model refused to answer"],
    ["Не задан адрес API", "Не задано адресу API", "No API address set"],
    ["Не задан ключ Anthropic API (панель оператора → Настройки или ANTHROPIC_API_KEY)", "Не задано ключ Anthropic API (панель оператора → Налаштування або ANTHROPIC_API_KEY)", "No Anthropic API key set (operator panel → Settings or ANTHROPIC_API_KEY)"],
    ["Не заданы адрес и модель ИИ в настройках", "Не задано адресу й модель ШІ в налаштуваннях", "No AI address and model set in the settings"],
    ["Нет связи с сервисом. Проверьте интернет и адрес API.", "Немає зв’язку із сервісом. Перевірте інтернет і адресу API.", "Cannot reach the service. Check the internet and the API address."],
    ["Ответ ИИ обрезан по длине (finish_reason: length):", "Відповідь ШІ обрізано за довжиною (finish_reason: length):", "The AI reply was cut off by length (finish_reason: length):"],
    ["Превышен лимит бесплатного тарифа. Подождите или выберите другую модель.", "Перевищено ліміт безкоштовного тарифу. Зачекайте або виберіть іншу модель.", "The free tier limit is exceeded. Wait or pick another model."],
    ["Проверка ИИ не прошла:", "Перевірка ШІ не пройшла:", "AI test failed:"],
    ["Проверка ИИ: работает, ответ за", "Перевірка ШІ: працює, відповідь за", "AI test: works, answered in"],
    ["Сервис недоступен из вашей страны.", "Сервіс недоступний із вашої країни.", "The service is not available in your country."],
    ["Сервис перегружен. Обычно это временно; можно выбрать другую модель.", "Сервіс перевантажений. Зазвичай це тимчасово; можна вибрати іншу модель.", "The service is overloaded. It is usually temporary; you can pick another model."],
    ["Список моделей не получен:", "Список моделей не отримано:", "Could not get the model list:"],
    ["Такой модели нет или она отключена для новых ключей. Выберите другую модель.", "Такої моделі немає або її вимкнено для нових ключів. Виберіть іншу модель.", "That model does not exist or is closed to new keys. Pick another model."],
    ["перегружена, пробуем", "перевантажена, пробуємо", "is overloaded, trying"],
    ["Необработанная ошибка:", "Необроблена помилка:", "Unhandled error:"],
    ["Непредвиденная ошибка:", "Непередбачена помилка:", "Unexpected error:"],
    ["Автозапуск с Windows включён", "Автозапуск із Windows увімкнено", "Start with Windows turned on"],
    ["Автозапуск с Windows выключен", "Автозапуск із Windows вимкнено", "Start with Windows turned off"],
    ["Установка обновления", "Встановлення оновлення", "Installing update"],
    ["и перезапуск", "і перезапуск", "and restarting"],
    ["Проверка обновлений: установлена последняя версия", "Перевірка оновлень: встановлено останню версію", "Update check: the latest version is installed,"],
    ["Найдена новая версия", "Знайдено нову версію", "New version found:"],
    [", скачивание", ", завантаження", ", downloading"],
    ["скачана и готова к установке", "завантажено, готова до встановлення", "downloaded and ready to install"],
    ["Не удалось проверить обновления:", "Не вдалося перевірити оновлення:", "Could not check for updates:"],
    ["нет связи с сервером обновлений (похоже, нет интернета)", "немає зв’язку із сервером оновлень (схоже, немає інтернету)", "cannot reach the update server (no internet?)"],
    [". Повторим через", ". Повторимо через", ". Retrying in"],
    ["Адрес вебхука для кабинета партнёра:", "Адреса вебхука для кабінету партнера:", "Webhook address for the partner dashboard:"],
    ["Не удалось запустить ngrok:", "Не вдалося запустити ngrok:", "Could not start ngrok:"],
    ["Панель оператора:", "Панель оператора:", "Operator panel:"],
    ["Не удалось расшифровать сохранённый ключ (", "Не вдалося розшифрувати збережений ключ (", "Could not decrypt the saved key ("],
    ["): введите его заново в «Настройках ИИ»", "): введіть його заново в «Налаштуваннях ШІ»", "): enter it again in AI settings"],
    ["Номер «", "Номер «", "Number “"],
    ["» подключён:", "» підключено:", "” connected:"],
    ["» не подключён", "» не підключено", "” is not connected"],
    ["»: QR-код принят, завершаем подключение", "»: QR-код прийнято, завершуємо підключення", "”: QR code accepted, finishing the connection"],
    ["»: вышли из аккаунта на телефоне, нужен новый QR-код", "»: вийшли з акаунта на телефоні, потрібен новий QR-код", "”: signed out on the phone, a new QR code is needed"],
    ["»: ждёт сканирования QR-кода", "»: чекає сканування QR-коду", "”: waiting for the QR code to be scanned"],
    ["»: не удалось сохранить резервную копию сессии:", "»: не вдалося зберегти резервну копію сесії:", "”: could not back up the session:"],
    ["»: ошибка после подключения:", "»: помилка після підключення:", "”: error after connecting:"],
    ["»: файл сессии был повреждён или пропал, восстановлен из резервной копии", "»: файл сесії було пошкоджено або втрачено, відновлено з резервної копії", "”: the session file was damaged or missing, restored from the backup"],
    [". Переподключение через", ". Перепідключення через", ". Reconnecting in"],
    ["WhatsApp не подключён", "WhatsApp не підключено", "WhatsApp is not connected"],
    ["Аккаунты бота не пишут друг другу", "Акаунти бота не пишуть одне одному", "The bot’s numbers never write to each other"],
    ["Сессия завершена на телефоне. Отсканируйте QR заново.", "Сесію завершено на телефоні. Відскануйте QR заново.", "The session was ended on the phone. Scan the QR code again."],
    ["Этот номер открыт в другом WhatsApp Web. Закройте его и перезапустите бота.", "Цей номер відкрито в іншому WhatsApp Web. Закрийте його й перезапустіть бота.", "This number is open in another WhatsApp Web. Close it and restart the bot."],
    ["нет связи с WhatsApp, похоже, пропал интернет", "немає зв’язку з WhatsApp, схоже, зник інтернет", "cannot reach WhatsApp, the internet seems to be down"],
    ["ошибка запуска:", "помилка запуску:", "start error:"],
    ["ошибка подключения:", "помилка підключення:", "connection error:"],
    ["связь потеряна (код", "зв’язок втрачено (код", "connection lost (code"],
    ["(попытка", "(спроба", "(attempt"],
    ["попыток)", "спроб)", "attempts)"],
    ["Не удалось отметить сообщение прочитанным:", "Не вдалося позначити повідомлення прочитаним:", "Could not mark the message as read:"],
    ["Неизвестный WA_PROVIDER:", "Невідомий WA_PROVIDER:", "Unknown WA_PROVIDER:"],
    ["Тестовый режим: отправка", "Тестовий режим: надсилання", "Test mode: sending"],
    ["не выполняется", "не виконується", "is skipped"],
    ["Программа запущена", "Програму запущено", "The app started"],
    ["Провайдер WhatsApp:", "Провайдер WhatsApp:", "WhatsApp provider:"],
    ["(тестовый режим)", "(тестовий режим)", "(test mode)"],

    // ---------- Desktop app ----------
    ["ИИ-ассистент WhatsApp", "ШІ-асистент WhatsApp", "WhatsApp AI Assistant"],
    ["Перед началом работы", "Перед початком роботи", "Before you start"],
    ["Программа подключается к обычному WhatsApp как WhatsApp Web. Это неофициальный способ: он нарушает условия WhatsApp, и номер могут заблокировать.", "Програма підключається до звичайного WhatsApp як WhatsApp Web. Це неофіційний спосіб: він порушує умови WhatsApp, і номер можуть заблокувати.", "The app connects to regular WhatsApp the way WhatsApp Web does. This is unofficial: it breaks WhatsApp’s terms and the number may be blocked."],
    ["Бот отвечает только тем, кто написал вам первым, не делает рассылок и шлёт не больше заданного лимита ответов в день.", "Бот відповідає лише тим, хто написав вам першим, не робить розсилок і надсилає не більше заданого ліміту відповідей на день.", "The bot only answers people who wrote to you first, never sends mass messages and stays within the daily reply limit."],
    ["Если клиент всерьёз спросит, человек ли с ним общается, бот честно ответит, что он виртуальный ассистент, и предложит позвать сотрудника.", "Якщо клієнт усерйоз запитає, чи з ним спілкується людина, бот чесно відповість, що він віртуальний асистент, і запропонує покликати співробітника.", "If a customer seriously asks whether they are talking to a person, the bot honestly says it is a virtual assistant and offers to call a staff member."],
    ["Понимаю, продолжить", "Розумію, продовжити", "I understand, continue"],
    ["Выйти", "Вийти", "Quit"],
    ["Закрыть программу?", "Закрити програму?", "Close the app?"],
    ["Пока программа закрыта, бот не отвечает клиентам.", "Поки програма закрита, бот не відповідає клієнтам.", "While the app is closed the bot does not answer customers."],
    ["Свернуть", "Згорнути", "Minimize"],
    ["Закрыть", "Закрити", "Close"],
    ["WhatsApp: нужна помощь", "WhatsApp: потрібна допомога", "WhatsApp: needs attention"],
    ["WhatsApp: проблема с подключением", "WhatsApp: проблема з підключенням", "WhatsApp: connection problem"],
    ["Клиент ждёт оператора", "Клієнт чекає оператора", "A customer is waiting for the operator"],
    ["ИИ не отвечает: клиенты ждут оператора", "ШІ не відповідає: клієнти чекають оператора", "The AI is not answering: customers wait for the operator"],
    ["Не удалось запустить бота:", "Не вдалося запустити бота:", "Could not start the bot:"],
    ["Сервер запущен на порту", "Сервер запущено на порту", "Server started on port"],
    ["Вебхук:", "Вебхук:", "Webhook:"],
    ["Провайдер:", "Провайдер:", "Provider:"],
    ["ИИ: заглушка (AI_MOCK=true)", "ШІ: заглушка (AI_MOCK=true)", "AI: stub (AI_MOCK=true)"],
    ["ИИ", "ШІ", "AI"],
    [" из ", " з ", " of "],
    [" за ", " за ", " in "],
  ];

  const LANGS = ["ru", "uk", "en"];
  const LOCALES = { ru: "ru-RU", uk: "uk-UA", en: "en-GB" };
  const exact = { uk: new Map(), en: new Map() };
  const phrases = { uk: [], en: [] };
  for (const [ru, uk, en] of ROWS) {
    exact.uk.set(ru, uk); exact.en.set(ru, en);
    if (ru.length >= 4) { phrases.uk.push([ru, uk]); phrases.en.push([ru, en]); }
  }
  // Longest first, so "Удалить диалог?" wins over "Удалить"
  for (const l of ["uk", "en"]) phrases[l].sort((a, b) => b[0].length - a[0].length);
  const CYR = /[А-Яа-яЁё]/;
  // Short units next to a number: "1,2 с", "5 мин", "12 симв."
  const UNITS = { uk: [[/(\d) с\b/g, "$1 с"], [/(\d) мин\b/g, "$1 хв"]], en: [[/(\d) с(?=[^А-Яа-яЁё]|$)/g, "$1 s"], [/(\d) мин(?=[^А-Яа-яЁё]|$)/g, "$1 min"]] };

  /** The text in `lang`: whole known texts, then known pieces inside longer ones. */
  function translate(text, lang) {
    if (!text || lang === "ru" || !exact[lang] || !CYR.test(text)) return text;
    const trimmed = text.trim();
    const whole = exact[lang].get(trimmed);
    if (whole !== undefined) return text.replace(trimmed, whole);
    let out = text;
    for (const [ru, tr] of phrases[lang]) if (out.includes(ru)) out = out.split(ru).join(tr);
    for (const [re, to] of UNITS[lang]) out = out.replace(re, to);
    return out;
  }

  function pickLang(saved, systemLang) {
    if (LANGS.includes(saved)) return saved;
    const s = String(systemLang || "").toLowerCase();
    if (s.startsWith("uk")) return "uk";
    if (s.startsWith("ru") || s.startsWith("be") || s.startsWith("kk")) return "ru";
    return "en";
  }

  const api = { LANGS, LOCALES, translate, pickLang };
  globalThis.i18n = api;

  // ---------- In the panel: translate what appears on screen ----------
  if (typeof document === "undefined") return;
  let saved = null; try { saved = localStorage.getItem("lang"); } catch {}
  const lang = pickLang(saved, navigator.language);
  api.lang = lang; api.locale = LOCALES[lang];
  document.documentElement.lang = lang;
  if (lang === "ru") return;

  // Customers' and operators' own words stay as written
  const SKIP = ".m:not(.system), .avatar, .name, .last, .quote, #btQuote, .who b, .tag, [data-noi18n], textarea, script, style";
  const ATTRS = ["title", "placeholder", "aria-label", "alt"];
  // Only text sitting right in these elements is kept: labels inside a message, like "Бот", are still translated
  const skipText = (el) => !el || el.matches(SKIP) || !!el.closest("[data-noi18n]");
  const skip = (el) => !el || !!el.closest("[data-noi18n]");
  // What we wrote last time: a text we translated ourselves is never translated again
  const doneText = new WeakMap(), doneAttr = new WeakMap();
  function fixText(node) {
    if (skipText(node.parentElement)) return;
    const v = node.nodeValue;
    if (doneText.get(node) === v) return;
    const t = translate(v, lang);
    doneText.set(node, t);
    if (t !== v) node.nodeValue = t;
  }
  function fixAttrs(el) {
    if (skip(el)) return;
    let done = doneAttr.get(el); if (!done) doneAttr.set(el, (done = {}));
    for (const a of ATTRS) {
      const v = el.getAttribute(a); if (!v || done[a] === v) continue;
      const t = translate(v, lang);
      done[a] = t;
      if (t !== v) el.setAttribute(a, t);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1) return;
    fixAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) n.nodeType === 3 ? fixText(n) : fixAttrs(n);
  }
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") fixText(m.target);
      else if (m.type === "attributes") fixAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  const start = () => {
    document.title = translate(document.title, lang);
    walk(document.body);
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
