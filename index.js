const Bot = require('./bot')
const { generateUsername } = require('./usernames')
const readline = require('readline')

const SERVER_CONFIG = {
  host: 'srv12.vrhosting.su',
  port: 25263,
  version: '1.16.5',
  password: 'bot12345',
}

class BotManager {
  constructor() {
    this.bots = new Map()
    this.rl = null
  }

  createBot(username) {
    if (!username) username = generateUsername()
    if (this.bots.has(username)) {
      console.log(`[Manager] Бот ${username} уже существует!`)
      return
    }

    const bot = new Bot(username, SERVER_CONFIG)
    this.bots.set(username, bot)
    bot.create()
    console.log(`[Manager] Создан бот: ${username}`)
    return bot
  }

  removeBot(username) {
    const bot = this.bots.get(username)
    if (!bot) {
      console.log(`[Manager] Бот ${username} не найден!`)
      return
    }
    bot.destroy()
    this.bots.delete(username)
    console.log(`[Manager] Удалён бот: ${username}`)
  }

  getBot(username) {
    return this.bots.get(username)
  }

  listBots() {
    if (this.bots.size === 0) {
      console.log('[Manager] Нет активных ботов')
      return
    }
    console.log(`[Manager] Активные боты (${this.bots.size}):`)
    this.bots.forEach((bot, name) => {
      const status = bot.alive ? '§aонлайн' : '§cоффлайн'
      const pos = bot.bot && bot.bot.entity ?
        `(${Math.floor(bot.bot.entity.position.x)}, ${Math.floor(bot.bot.entity.position.y)}, ${Math.floor(bot.bot.entity.position.z)})` : '(нет позиции)'
      console.log(`  ${name} - ${status} ${pos}`)
    })
  }

  chatAll(message) {
    this.bots.forEach((bot) => {
      if (bot.alive) bot.chat(message)
    })
  }

  commandAll(cmd) {
    this.bots.forEach((bot) => {
      if (bot.alive) bot.command(cmd)
    })
  }

  startConsole() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    })

    console.log('')
    console.log('§6=== Minecraft Bot Manager ===')
    console.log('§fКоманды:')
    console.log('  §ecreate [ник] §7- создать бота')
    console.log('  §eremove <ник> §7- удалить бота')
    console.log('  §elist §7- список ботов')
    console.log('  §echat <ник> <сообщение> §7- написать в чат от имени бота')
    console.log('  §ecommand <ник> <команда> §7- выполнить команду от имени бота')
    console.log('  §echatall <сообщение> §7- все боты пишут в чат')
    console.log('  §ecommandall <команда> §7- все боты выполняют команду')
    console.log('  §espawn <ник> §7- телепортировать на спавн')
    console.log('  §estatus <ник> §7- статус бота')
    console.log('  §ehelp §7- помощь')
    console.log('  §equit §7- выход')
    console.log('')

    this.askCommand()
  }

  askCommand() {
    this.rl.question('§6> §f', (input) => {
      const parts = input.trim().split(' ')
      const cmd = parts[0]?.toLowerCase()
      const args = parts.slice(1)

      switch (cmd) {
        case 'create':
        case 'c':
          const username = args[0] || null
          this.createBot(username)
          break

        case 'remove':
        case 'r':
        case 'delete':
        case 'd':
          if (!args[0]) { console.log('[Manager] Укажи ник: remove <ник>'); break }
          this.removeBot(args[0])
          break

        case 'list':
        case 'ls':
          this.listBots()
          break

        case 'chat':
        case 'msg':
          if (args.length < 2) { console.log('[Manager] Usage: chat <ник> <сообщение>'); break }
          const chatBot = this.getBot(args[0])
          if (!chatBot) { console.log(`[Manager] Бот ${args[0]} не найден!`); break }
          chatBot.chat(args.slice(1).join(' '))
          console.log(`[Manager] ${args[0]}: ${args.slice(1).join(' ')}`)
          break

        case 'command':
        case 'cmd':
          if (args.length < 2) { console.log('[Manager] Usage: command <ник> <команда>'); break }
          const cmdBot = this.getBot(args[0])
          if (!cmdBot) { console.log(`[Manager] Бот ${args[0]} не найден!`); break }
          cmdBot.command(args.slice(1).join(' '))
          console.log(`[Manager] ${args[0]}: /${args.slice(1).join(' ')}`)
          break

        case 'chatall':
          if (!args[0]) { console.log('[Manager] Usage: chatall <сообщение>'); break }
          this.chatAll(args.join(' '))
          console.log(`[Manager] Все боты: ${args.join(' ')}`)
          break

        case 'commandall':
        case 'cmdall':
          if (!args[0]) { console.log('[Manager] Usage: commandall <команда>'); break }
          this.commandAll(args.join(' '))
          console.log(`[Manager] Все боты: /${args.join(' ')}`)
          break

        case 'password':
        case 'pass':
          if (!args[0]) { console.log('[Manager] Usage: password <пароль>'); break }
          SERVER_CONFIG.password = args[0]
          console.log(`[Manager] Пароль установлен: ${args[0]}`)
          break

        case 'spawn':
          if (!args[0]) { console.log('[Manager] Usage: spawn <ник>'); break }
          const spawnBot = this.getBot(args[0])
          if (!spawnBot) { console.log(`[Manager] Бот ${args[0]} не найден!`); break }
          spawnBot.command('spawn')
          console.log(`[Manager] ${args[0]} телепортирован на спавн`)
          break

        case 'status':
          if (!args[0]) { console.log('[Manager] Usage: status <ник>'); break }
          const statusBot = this.getBot(args[0])
          if (!statusBot) { console.log(`[Manager] Бот ${args[0]} не найден!`); break }
          const status = statusBot.getStatus()
          console.log(`[Manager] ${status.username}:`)
          console.log(`  Онлайн: ${status.alive ? 'да' : 'нет'}`)
          console.log(`  Позиция: ${status.position ? `(${status.position.x}, ${status.position.y}, ${status.position.z})` : 'нет'}`)
          console.log(`  Сообщений: ${status.stats.messagesSent}`)
          console.log(`  Смертей: ${status.stats.deaths}`)
          console.log(`  Переподключений: ${status.stats.rejoins}`)
          break

        case 'help':
        case 'h':
          console.log('§6=== Команды ===')
          console.log('  §ecreate [ник] §7- создать бота (авто-ник если пусто)')
          console.log('  §eremove <ник> §7- удалить бота')
          console.log('  §elist §7- список всех ботов')
          console.log('  §echat <ник> <текст> §7- написать от имени бота')
          console.log('  §ecommand <ник> <cmd> §7- команда от имени бота')
          console.log('  §echatall <текст> §7- все боты пишут')
          console.log('  §ecommandall <cmd> §7- все боты выполняют')
          console.log('  §espawn <ник> §7- телепорт на спавн')
          console.log('  §epassword <пароль> §7- установить пароль для ботов')
          console.log('  §estatus <ник> §7- информация о боте')
          console.log('  §equit §7- выход')
          break

        case 'quit':
        case 'exit':
        case 'q':
          console.log('[Manager] Выход...')
          this.bots.forEach((bot) => bot.destroy())
          this.rl.close()
          process.exit(0)
          break

        default:
          if (cmd) console.log(`[Manager] Неизвестная команда: ${cmd}. Напиши help`)
          break
      }

      this.askCommand()
    })
  }
}

// Запуск
const manager = new BotManager()
console.log('§6=== Minecraft Bot Manager ===')
console.log(`§fСервер: ${SERVER_CONFIG.host}:${SERVER_CONFIG.port}`)
console.log('§fЗагрузка...')

// Создаём первого бота автоматически
setTimeout(() => {
  manager.createBot()
  manager.startConsole()
}, 2000)
