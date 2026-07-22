const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')

class Bot {
  constructor(username, config) {
    this.username = username
    this.config = config
    this.bot = null
    this.alive = false
    this.registered = false
    this.inGame = false
    this.server = 'lobby'
    this.movements = null
    this.chatCooldown = false
    this.serverMessages = []
    this.behaviors = {
      randomMove: false,
      chatReply: false,
      lookAround: false,
      jump: false,
      gather: false,
    }
    this.stats = {
      messagesSent: 0,
      distanceMoved: 0,
      deaths: 0,
      rejoins: 0,
    }
    this.intervals = []
  }

  create() {
    this.registered = false
    this.inGame = false
    this.server = 'lobby'

    this.bot = mineflayer.createBot({
      host: this.config.host,
      port: this.config.port,
      username: this.username,
      version: this.config.version || '1.16.5',
      respawn: true,
    })

    this.bot.loadPlugin(pathfinder)

    this.bot.on('login', () => {
      console.log(`[${this.username}] Подключился`)
    })

    this.bot.on('spawn', () => {
      this.alive = true
      this.stats.rejoins++
      console.log(`[${this.username}] Заспавнился на ${this.server}`)

      try {
        const mcData = require('minecraft-data')(this.bot.version)
        this.movements = new Movements(this.bot, mcData)
        this.movements.allowSprinting = true
        this.bot.pathfinder.setMovements(this.movements)
      } catch(e) {}

      if (!this.registered) {
        setTimeout(() => {
          const pass = this.config.password || 'bot12345'
          this.bot.chat(`/reg ${pass} ${pass}`)
          console.log(`[${this.username}] Регистрация`)
          this.registered = true
        }, 2000)
      }
    })

    this.bot.on('message', (json) => {
      const msg = json.toString()
      this.serverMessages.push({ time: Date.now(), text: msg })
      if (this.serverMessages.length > 100) this.serverMessages.shift()

      if (msg.includes('Bot-Filter') || msg.includes('rejoin') || msg.includes('exceeded')) {
        console.log(`[${this.username}] Bot-Filter кик`)
        this.alive = false
        this.registered = false
        this.inGame = false
        this.server = 'lobby'
        this.stopBehavior()
        setTimeout(() => this.create(), 15000)
        try { this.bot.quit() } catch(e) {}
        return
      }

      if (msg.includes('Зарегистрируйтесь') || msg.includes('/reg')) {
        if (!this.registered) {
          const pass = this.config.password || 'zons123123'
          this.bot.chat(`/reg ${pass} ${pass}`)
          this.registered = true
        }
      }
      if (msg.includes('Войдите') || msg.includes('/login')) {
        const pass = this.config.password || 'zons123123'
        this.bot.chat(`/login ${pass}`)
      }

      if (msg.includes('Успешная регистрация') || msg.includes('Успешный вход') || msg.includes('Добро пожаловать') || msg.includes('Добро пожаловать на сервер')) {
        if (this.server !== 'grief-1' && this.registered) {
          console.log(`[${this.username}] В лобби, переходу на grief-1...`)
          setTimeout(() => this.joinGrief(), 2000)
        }
      }

      if (msg.includes('grief') || msg.includes('Grief') || msg.includes('Вы на сервере')) {
        console.log(`[${this.username}] Сообщение сервера: ${msg.substring(0, 100)}`)
      }
    })

    this.bot.on('title', (text) => {
      const msg = text.toString()
      if (msg.includes('напишите') || msg.includes('type') || msg.includes('введите')) {
        const num = msg.match(/\d+/)
        if (num) {
          this.bot.chat(num[0])
          console.log(`[${this.username}] Ответил: ${num[0]}`)
        }
      }
    })

    this.bot.on('kicked', (reason) => {
      console.log(`[${this.username}] Кикнут: ${reason}`)
      this.stopBehavior()
      this.alive = false
      this.registered = false
      this.inGame = false
      this.server = 'lobby'
      setTimeout(() => this.create(), 5000)
    })

    this.bot.on('error', (err) => {
      console.log(`[${this.username}] Ошибка: ${err.message}`)
    })

    this.bot.on('end', (reason) => {
      console.log(`[${this.username}] Отключился: ${reason}`)
      this.stopBehavior()
      this.alive = false
      this.registered = false
      this.inGame = false
      this.server = 'lobby'
      setTimeout(() => this.create(), 5000)
    })
  }

  joinGrief() {
    if (!this.bot || !this.alive) return
    if (this.server === 'grief-1') return
    console.log(`[${this.username}] Перехожу на grief-1...`)
    this.stopBehavior()
    this.bot.chat('/server grief-1')
    this.server = 'grief-1'
  }

  chat(message) {
    if (this.bot && this.alive) {
      this.bot.chat(message)
      this.stats.messagesSent++
      this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${message}` })
    }
  }

  command(cmd) {
    if (this.bot && this.alive) {
      this.bot.chat('/' + cmd)
      this.stats.messagesSent++
      this.serverMessages.push({ time: Date.now(), text: `[BOT →] /${cmd}` })
    }
  }

  say(message) {
    if (this.bot && this.alive) {
      this.bot.chat(message)
      this.stats.messagesSent++
    }
  }

  look(yaw, pitch) {
    if (this.bot && this.alive) {
      this.bot.look(yaw || Math.random() * Math.PI * 2, pitch || 0)
    }
  }

  jump() {
    if (!this.bot || !this.alive) return
    this.bot.setControlState('jump', true)
    setTimeout(() => {
      if (this.bot) this.bot.setControlState('jump', false)
    }, 500)
  }

  moveForward(duration) {
    if (!this.bot || !this.alive) return
    this.bot.setControlState('forward', true)
    setTimeout(() => {
      if (this.bot) this.bot.setControlState('forward', false)
    }, duration || 2000)
  }

  stopBehavior() {
    this.intervals.forEach(id => clearInterval(id))
    this.intervals = []
    this.behaviors.randomWalk = false
    this.behaviors.chatReply = false
  }

  startRandomWalk() {
    if (!this.bot || !this.alive) return
    this.behaviors.randomWalk = true
    let lastPos = null
    let stuckCount = 0

    const walk = () => {
      if (!this.behaviors.randomWalk || !this.bot || !this.alive) return

      const pos = this.bot.entity.position
      if (lastPos && pos.distanceTo(lastPos) < 0.3) {
        stuckCount++
        if (stuckCount >= 2) {
          const yaw = Math.random() * Math.PI * 2
          this.bot.look(yaw, 0)
          this.bot.setControlState('jump', true)
          setTimeout(() => {
            if (this.bot) this.bot.setControlState('jump', false)
          }, 400)
          stuckCount = 0
          lastPos = pos.clone()
          return
        }
      } else {
        stuckCount = 0
      }
      lastPos = pos.clone()

      const yaw = Math.random() * Math.PI * 2
      this.bot.look(yaw, 0)
      this.bot.setControlState('forward', true)
      this.bot.setControlState('sprint', Math.random() > 0.5)
      setTimeout(() => {
        if (this.bot) {
          this.bot.setControlState('forward', false)
          this.bot.setControlState('sprint', false)
        }
      }, 1000 + Math.random() * 3000)
    }
    walk()
    const id = setInterval(walk, 3000 + Math.random() * 5000)
    this.intervals.push(id)
  }

  stopRandomWalk() {
    this.behaviors.randomWalk = false
    if (this.bot) {
      this.bot.setControlState('forward', false)
      this.bot.setControlState('sprint', false)
      this.bot.setControlState('jump', false)
    }
  }

  startRandomChat() {
    if (!this.bot || !this.alive) return
    this.behaviors.chatReply = true
    const phrases = [
      'Привет всем!', 'Как дела?', 'Норм сервер', 'Кто тут?',
      'Хаю хай', 'Всем привет', 'Играем?', 'Хороший сервер',
      'Кто со мной?', 'Норм', 'Хай', 'Приветик',
      'Красиво тут', 'Классный сервер', 'Здарова',
      'Кто хочет в клан?', 'Нормально тут', 'Мне нравится',
      'Ау', 'Есть кто?', 'Всем добра', 'Хорошо тут',
    ]
    const chat = () => {
      if (!this.behaviors.chatReply || !this.bot || !this.alive) return
      const msg = '!' + phrases[Math.floor(Math.random() * phrases.length)]
      this.bot.chat(msg)
      this.stats.messagesSent++
      this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${msg}` })
    }
    chat()
    const id = setInterval(chat, 30000 + Math.random() * 60000)
    this.intervals.push(id)
  }

  stopRandomChat() {
    this.behaviors.chatReply = false
  }

  destroy() {
    this.stopBehavior()
    if (this.bot) {
      try { this.bot.quit() } catch(e) {}
      this.bot = null
    }
    this.alive = false
  }

  getStatus() {
    const pos = this.bot && this.bot.entity ? this.bot.entity.position : null
    return {
      username: this.username,
      alive: this.alive,
      registered: this.registered,
      server: this.server,
      behaviors: { ...this.behaviors },
      position: pos ? {
        x: Math.floor(pos.x),
        y: Math.floor(pos.y),
        z: Math.floor(pos.z),
      } : null,
      stats: this.stats,
      recentMessages: this.serverMessages.slice(-20),
    }
  }
}

module.exports = Bot
