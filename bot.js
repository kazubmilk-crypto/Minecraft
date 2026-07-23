const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const http = require('http')
const https = require('https')

const AI_API_KEY = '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'
const AI_MODEL = 'llama-3.3-70b-versatile'

function askAI(message) {
  return new Promise((resolve) => {
    const body = JSON.stringify({
      model: AI_MODEL,
      messages: [
        { role: 'system', content: 'Ты обычный игрок на майнкрафт сервере. Отвечай очень коротко на русском. 1 предложение. Без markdown. Просто текст. Не начинай ответ с имени бота.' },
        { role: 'user', content: message },
      ],
      max_tokens: 80,
      temperature: 0.7,
    })
    const req = https.request({
      hostname: 'api.groq.com',
      path: '/openai/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AI_API_KEY}`,
      },
    }, (res) => {
      let data = ''
      res.on('data', c => data += c)
      res.on('end', () => {
        try {
          const json = JSON.parse(data)
          if (json.error) {
            console.log(`[AI] Ошибка: ${json.error.message}`)
            resolve(null)
          } else {
            let content = json.choices?.[0]?.message?.content || null
            if (content) {
              content = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
              content = content.replace(/\*[^*]+\*/g, '').trim()
              if (content.length > 100) content = content.substring(0, 100)
            }
            resolve(content)
          }
        } catch(e) {
          console.log(`[AI] Ошибка парсинга: ${data.substring(0, 200)}`)
          resolve(null)
        }
      })
    })
    req.on('error', (e) => {
      console.log(`[AI] Сетевая ошибка: ${e.message}`)
      resolve(null)
    })
    req.setTimeout(10000, () => { req.destroy(); resolve(null) })
    req.write(body)
    req.end()
  })
}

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
      aiChat: false,
      aiChatAll: false,
      execCommands: false,
      pvp: false,
    }
    this.aiCooldown = false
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
    this.loggedIn = false
    this.captchaPassed = false
    this.captchaCode = null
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
      this.reconnectAttempts = 0
      this.stats.rejoins++
      console.log(`[${this.username}] Заспавнился на ${this.server}`)

      try {
        const mcData = require('minecraft-data')(this.bot.version)
        this.movements = new Movements(this.bot, mcData)
        this.movements.allowSprinting = true
        this.bot.pathfinder.setMovements(this.movements)
      } catch(e) {}
    })

    this.bot.on('windowOpen', (window) => {
      if (this.captchaPassed) return
      const title = window.title || ''
      console.log(`[${this.username}] GUI открыто: ${title}`)
      if (title.toLowerCase().includes('бот') || title.toLowerCase().includes('captcha') || title.toLowerCase().includes('капча') || title.toLowerCase().includes('против')) {
        const slots = window.slots
        for (let i = 0; i < slots.length; i++) {
          const item = slots[i]
          if (!item) continue
          const name = item.name || ''
          if (name.includes('lime') || name.includes('green') || name.includes('green_terracotta')) {
            console.log(`[${this.username}] Нашёл зелёную плашку в слоте ${i}, кликаю!`)
            setTimeout(() => {
              if (this.bot) this.bot.clickWindow(i, 0, 0)
            }, 300)
            return
          }
        }
        console.log(`[${this.username}] Зелёная плашка не найдена, пробую все слоты...`)
        for (let i = 0; i < slots.length; i++) {
          const item = slots[i]
          if (!item) continue
          const name = item.name || ''
          const display = item.stack?.nbt?.tag?.display?.Name || ''
          if (name.includes('stained_glass_pane') && !name.includes('red') && !name.includes('white')) {
            console.log(`[${this.username}] Нашёл не-красную плашку: ${name} в слоте ${i}`)
            setTimeout(() => {
              if (this.bot) this.bot.clickWindow(i, 0, 0)
            }, 300)
            return
          }
        }
      }
    })

    this.bot.on('message', (json) => {
      const msg = json.toString()
      const msgLow = msg.toLowerCase()
      console.log(`[${this.username}] MSG: "${msg}" | low: "${msgLow}"`)
      this.serverMessages.push({ time: Date.now(), text: msg })
      if (this.serverMessages.length > 100) this.serverMessages.shift()

      if (msg.includes('Bot-Filter') || msg.includes('rejoin') || msg.includes('exceeded')) {
        console.log(`[${this.username}] Bot-Filter кик`)
        this.alive = false
        this.registered = false
        this.loggedIn = false
        this.captchaPassed = false
        this.inGame = false
        this.server = 'lobby'
        this.stopBehavior()
        setTimeout(() => this.create(), 15000)
        try { this.bot.quit() } catch(e) {}
        return
      }

      if (msgLow.includes('неверн') || msgLow.includes('неправильн') || msgLow.includes('ошибк') || msgLow.includes('уже вошёл') || msgLow.includes('уже вошел')) {
        console.log(`[${this.username}] Ошибка: ${msg.substring(0, 100)}`)
        if (msgLow.includes('уже зарегистрирован') || msgLow.includes('уже зарег')) {
          this.registered = true
          const pass = this.config.password || 'zons123123'
          this.bot.chat(`/login ${pass}`)
          this.loggedIn = true
          console.log(`[${this.username}] Повторная попытка логина`)
        }
      }

      if (msgLow.includes('уже зарегистрирован') || msgLow.includes('уже зарег')) {
        if (!this.loggedIn) {
          const pass = this.config.password || 'zons123123'
          this.bot.chat(`/login ${pass}`)
          this.loggedIn = true
          console.log(`[${this.username}] Аккаунт существует, логинюсь`)
        }
        return
      }

      if (msgLow.includes('зарегистрируйтесь') || msgLow.includes('войдите') || msgLow.includes('/reg') || msgLow.includes('/login') || msgLow.includes('пароль') || msgLow.includes('введите')) {
        if (!this.registered && !this.loggedIn) {
          const pass = this.config.password || 'zons123123'
          this.bot.chat(`/reg ${pass} ${pass}`)
          this.registered = true
          console.log(`[${this.username}] Пробую зарегистрироваться`)
        } else if (this.registered && !this.loggedIn) {
          const pass = this.config.password || 'zons123123'
          this.bot.chat(`/login ${pass}`)
          this.loggedIn = true
          console.log(`[${this.username}] Залогинился`)
        }
      }

      if (msg.includes('Успешная регистрация') || msg.includes('Успешный вход') || msg.includes('Добро пожаловать') || msg.includes('Добро пожаловать на сервер')) {
        this.alive = true
        this.reconnectAttempts = 0
        console.log(`[${this.username}] В лобби, переходу на grief-1...`)
        if (this.server !== 'grief-1' && this.captchaPassed) {
          setTimeout(() => this.joinGrief(), 2000)
        }
      }

      if (msg.includes('Вы прошли проверку') || msg.includes('Удачной игры') || msg.includes('проверку') || msg.includes('PROVED') || msg.includes('Captcha passed') || msg.includes('Welcome!') || msg.includes('допущен') || msg.includes('Допущен') || msg.includes('пропущен') || msg.includes('капча пройдена')) {
        if (!this.captchaPassed) {
          this.captchaPassed = true
          console.log(`[${this.username}] Капча пройдена! Перехожу на grief-1...`)
          setTimeout(() => this.bot.chat('/server grief-1'), 1000)
        }
      }

      const codeMatch = msg.match(/CODE:\s*(\d{4})/)
      if (codeMatch && !this.captchaPassed) {
        const code = codeMatch[1]
        console.log(`[${this.username}] Капча: ${code}, отправляю...`)
        setTimeout(() => {
          if (this.bot && this.alive) this.bot.chat(code)
        }, 500)
      }

      if (msg.includes('grief') || msg.includes('Grief') || msg.includes('Вы на сервере') || msg.includes('Вы перенесены')) {
        this.alive = true
        console.log(`[${this.username}] Сообщение сервера: ${msg.substring(0, 100)}`)
      }

      console.log(`[${this.username}] RAW MSG: "${msg}"`)

      const chatMatch = msg.match(/^(?:\[[\w]+\]\s*)?([\wА-Яа-яЁё]+)[\s>]+(.+)/)
      if (chatMatch) {
        console.log(`[${this.username}] CHAT MATCH: sender=${chatMatch[1]} text=${chatMatch[2]}`)
      }

      if (chatMatch && chatMatch[1] !== this.username && this.behaviors.aiChat && !this.aiCooldown) {
        const sender = chatMatch[1]
        const chatText = chatMatch[2].trim()
        let question
        if (this.behaviors.aiChatAll) {
          question = chatText
        } else {
          const mentionedBot = chatText.toLowerCase().includes(this.username.toLowerCase())
          if (!mentionedBot) return
          question = chatText.replace(new RegExp(this.username, 'gi'), '').trim()
        }
        console.log(`[${this.username}] AI запрос от ${sender}: ${question}`)
        this.aiCooldown = true
        setTimeout(() => { this.aiCooldown = false }, 5000)
        askAI(question).then(reply => {
          if (reply && this.bot) {
            const chatMsg = '!' + reply.substring(0, 199)
            this.bot.chat(chatMsg)
            this.stats.messagesSent++
            this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${chatMsg}` })
          } else if (!reply) {
            setTimeout(() => {
              this.aiCooldown = false
              askAI(chatText).then(reply2 => {
                if (reply2 && this.bot) {
                  const chatMsg = '!' + reply2.substring(0, 199)
                  this.bot.chat(chatMsg)
                  this.stats.messagesSent++
                  this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${chatMsg}` })
                }
              })
            }, 6000)
          }
        }).catch(err => {
          console.log(`[${this.username}] AI ошибка: ${err.message}`)
        })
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

    this.bot.on('chat', (username, message) => {
      if (username === this.username) return
      console.log(`[${this.username}] Чат от ${username}: ${message}`)

      if (this.behaviors.execCommands) {
        const msg = message.replace(/^[\wА-Яа-яЁё]+\s+/, '').trim()

        const directCmd = msg.match(/^\/(\w+)\s*(.*)/)
        if (directCmd) {
          const cmd = msg
          console.log(`[${this.username}] Выполняю команду: ${cmd}`)
          this.bot.chat(cmd)
          this.stats.messagesSent++
          this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${cmd}` })
          return
        }

        const cmdWords = ['напиши', 'напишите', 'сделай', 'сделайте', 'выполни', 'тыкни', 'отправь', 'напиши команду', 'выполни команду']
        for (const word of cmdWords) {
          if (msg.toLowerCase().startsWith(word)) {
            const rest = msg.substring(word.length).trim()
            const cmdMatch = rest.match(/^\/?(\w+)\s*(.*)/)
            if (cmdMatch) {
              const cmd = `/${cmdMatch[1]}${cmdMatch[2] ? ' ' + cmdMatch[2] : ''}`
              console.log(`[${this.username}] Выполняю команду: ${cmd}`)
              this.bot.chat(cmd)
              this.stats.messagesSent++
              this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${cmd}` })
              return
            }
          }
        }

        const anyCmd = msg.match(/(\/\w+\s*\S*)/)
        if (anyCmd) {
          const cmd = anyCmd[1].trim()
          console.log(`[${this.username}] Выполняю команду: ${cmd}`)
          this.bot.chat(cmd)
          this.stats.messagesSent++
          this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${cmd}` })
          return
        }
      }

      if (!this.behaviors.aiChat) return
      if (this.aiCooldown) return
      let question
      if (this.behaviors.aiChatAll) {
        question = message
      } else {
        const mentionedBot = message.toLowerCase().includes(this.username.toLowerCase())
        if (!mentionedBot) return
        question = message.replace(new RegExp(this.username, 'gi'), '').trim()
      }
      console.log(`[${this.username}] AI запрос: ${question}`)
      this.aiCooldown = true
      setTimeout(() => { this.aiCooldown = false }, 5000)
      askAI(question).then(reply => {
        if (reply && this.bot) {
          const chatMsg = '!' + reply.substring(0, 199)
          this.bot.chat(chatMsg)
          this.stats.messagesSent++
          this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${chatMsg}` })
        }
      }).catch(err => {
        console.log(`[${this.username}] AI ошибка: ${err.message}`)
      })
    })

    this.bot.on('kicked', (reason) => {
      console.log(`[${this.username}] Кикнут: ${reason}`)
      this.stopBehavior()
      this.alive = false
      this.registered = false
      this.loggedIn = false
      this.captchaPassed = false
      this.inGame = false
      this.server = 'lobby'
      this.reconnectAttempts = (this.reconnectAttempts || 0) + 1
      const delay = Math.min(this.reconnectAttempts * 5000, 60000)
      console.log(`[${this.username}] Реконнект через ${delay/1000}с (попытка ${this.reconnectAttempts})`)
      setTimeout(() => this.create(), delay)
    })

    this.bot.on('error', (err) => {
      console.log(`[${this.username}] Ошибка: ${err.message}`)
    })

    this.bot.on('end', (reason) => {
      console.log(`[${this.username}] Отключился: ${reason}`)
      this.stopBehavior()
      this.alive = false
      this.registered = false
      this.loggedIn = false
      this.captchaPassed = false
      this.inGame = false
      this.server = 'lobby'
      this.reconnectAttempts = (this.reconnectAttempts || 0) + 1
      const delay = Math.min(this.reconnectAttempts * 5000, 60000)
      console.log(`[${this.username}] Реконнект через ${delay/1000}с (попытка ${this.reconnectAttempts})`)
      setTimeout(() => this.create(), delay)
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
    let phase = 'idle'
    let phaseEnd = 0

    const stopAll = () => {
      if (!this.bot) return
      this.bot.setControlState('forward', false)
      this.bot.setControlState('back', false)
      this.bot.setControlState('left', false)
      this.bot.setControlState('right', false)
      this.bot.setControlState('sprint', false)
      this.bot.setControlState('jump', false)
    }

    const lookAtRandom = () => {
      if (!this.bot || !this.alive) return
      const yaw = Math.random() * Math.PI * 2
      const pitch = (Math.random() - 0.5) * 0.5
      this.bot.look(yaw, pitch)
    }

    const lookAtNearestPlayer = () => {
      if (!this.bot || !this.alive) return
      const players = Object.values(this.bot.players)
        .filter(p => p.username !== this.username && p.entity)
      if (players.length > 0) {
        const nearest = players.sort((a, b) => {
          const dA = a.entity.position.distanceTo(this.bot.entity.position)
          const dB = b.entity.position.distanceTo(this.bot.entity.position)
          return dA - dB
        })[0]
        const dir = nearest.entity.position.minus(this.bot.entity.position)
        const yaw = Math.atan2(-dir.x, -dir.z)
        this.bot.look(yaw, 0)
      }
    }

    const walkToYaw = (yaw, sprint) => {
      if (!this.bot || !this.alive) return
      this.bot.look(yaw, 0)
      this.bot.setControlState('forward', true)
      this.bot.setControlState('sprint', sprint)
    }

    const tick = () => {
      if (!this.behaviors.randomWalk || !this.bot || !this.alive) return
      const now = Date.now()

      if (now < phaseEnd) return

      const pos = this.bot.entity.position
      if (lastPos && pos.distanceTo(lastPos) < 0.2) {
        stuckCount++
      } else {
        stuckCount = 0
      }
      lastPos = pos.clone()

      if (stuckCount >= 3) {
        stopAll()
        this.bot.setControlState('jump', true)
        setTimeout(() => {
          if (this.bot) this.bot.setControlState('jump', false)
        }, 400)
        const yaw = Math.random() * Math.PI * 2
        this.bot.look(yaw, 0)
        stuckCount = 0
        phaseEnd = now + 1000
        return
      }

      const roll = Math.random()

      if (roll < 0.15) {
        stopAll()
        phase = 'look'
        phaseEnd = now + 2000 + Math.random() * 3000
        lookAtRandom()
        return
      }

      if (roll < 0.25) {
        stopAll()
        phase = 'lookPlayer'
        phaseEnd = now + 2000 + Math.random() * 4000
        lookAtNearestPlayer()
        return
      }

      if (roll < 0.35) {
        stopAll()
        phase = 'afk'
        phaseEnd = now + 3000 + Math.random() * 8000
        return
      }

      if (roll < 0.45) {
        stopAll()
        phase = 'strafe'
        const yaw = Math.random() * Math.PI * 2
        this.bot.look(yaw, 0)
        this.bot.setControlState('left', true)
        phaseEnd = now + 500 + Math.random() * 1500
        setTimeout(stopAll, phaseEnd - now)
        return
      }

      stopAll()
      phase = 'walk'
      const yaw = Math.random() * Math.PI * 2
      const sprint = Math.random() > 0.6
      walkToYaw(yaw, sprint)
      const dur = 1500 + Math.random() * 4000
      phaseEnd = now + dur
      setTimeout(() => {
        stopAll()
        if (Math.random() > 0.5) {
          this.bot.setControlState('jump', true)
          setTimeout(() => {
            if (this.bot) this.bot.setControlState('jump', false)
          }, 300)
        }
      }, dur - 300)
    }

    tick()
    const id = setInterval(tick, 500)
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
    const chat = () => {
      if (!this.behaviors.chatReply || !this.bot || !this.alive) return
      if (this.behaviors.aiChat) return
      const questions = [
        'как дела у всех?', 'чем занимаетесь?', 'что строите?',
        'кто хочет вместе поиграть?', 'какой у вас любимый блок?',
        'вы тут часто играете?', 'есть кто живой?', 'что делаете?',
        'как проходит день?', 'кто в каком биоме был?', 'что нашли сегодня?',
        'какой ресурс ищете?', 'вы за какую сторону?', 'строите дома?',
        'кто с кем в команде?', 'какой скин у вас?', 'нравится сервер?',
        'кто хочет в клан?', 'что нового построили?', 'какой план на сегодня?',
      ]
      const q = questions[Math.floor(Math.random() * questions.length)]
      const msg = '!' + q
      this.bot.chat(msg)
      this.stats.messagesSent++
      this.serverMessages.push({ time: Date.now(), text: `[BOT →] ${msg}` })
    }
    chat()
    const id = setInterval(chat, 30000)
    this.intervals.push(id)
  }

  stopRandomChat() {
    this.behaviors.chatReply = false
  }

  startPvp() {
    if (!this.bot || !this.alive) return
    this.behaviors.pvp = true
    let eating = false
    let canAttack = true

    const stopAll = () => {
      if (!this.bot) return
      this.bot.setControlState('forward', false)
      this.bot.setControlState('back', false)
      this.bot.setControlState('left', false)
      this.bot.setControlState('right', false)
      this.bot.setControlState('sprint', false)
      this.bot.setControlState('jump', false)
    }

    const getNearest = () => {
      if (!this.bot) return null
      const players = Object.values(this.bot.players)
        .filter(p => p.username !== this.username && p.entity && p.entity.position)
      if (!players.length) return null
      return players.sort((a, b) => {
        return a.entity.position.distanceTo(this.bot.entity.position) -
               b.entity.position.distanceTo(this.bot.entity.position)
      })[0]
    }

    let equippingTotem = false

    const closeWindow = () => {
      try {
        const winId = this.bot.inventory.window ? this.bot.inventory.window.id : 0
        if (winId !== 0) this.bot._client.write('close_window', { windowId: winId })
      } catch (e) {}
    }

    const equipTotem = async () => {
      if (!this.bot || eating || equippingTotem) return
      if (this.bot.health > 10) return
      const inOffhand = this.bot.inventory.slots[45]
      if (inOffhand && inOffhand.name === 'totem_of_undying') return
      const totemItem = this.bot.inventory.items().find(i => i.name === 'totem_of_undying')
      if (!totemItem) return
      equippingTotem = true
      try {
        closeWindow()
        await new Promise(r => setTimeout(r, 100))
        await this.bot.equip(totemItem, 'off-hand')
        console.log(`[${this.username}] Тотем в левую руку!`)
      } catch (e) {
        console.log(`[${this.username}] Тотем ошибка: ${e.message}`)
      }
      equippingTotem = false
    }

    const eatGoldenApple = async () => {
      if (!this.bot || eating) return
      if (this.bot.health > 12) return
      const gapple = this.bot.inventory.items().find(i => i.name === 'golden_apple' || i.name === 'enchanted_golden_apple')
      if (!gapple) return
      const sword = this.bot.inventory.items().find(i => i.name.includes('sword'))
      eating = true
      stopAll()
      try {
        closeWindow()
        await new Promise(r => setTimeout(r, 100))
        const hotbarIdx = this.bot.inventory.slots.indexOf(gapple)
        if (hotbarIdx >= 36 && hotbarIdx <= 44) {
          this.bot.setQuickBarSlot(hotbarIdx - 36)
        } else {
          await this.bot.equip(gapple, 'hand')
        }
        console.log(`[${this.username}] Ем золотое яблоко...`)
        this.bot.activateItem()
        await this.bot.consume()
        console.log(`[${this.username}] Съел!`)
        await new Promise(r => setTimeout(r, 1000))
      } catch (e) {
        console.log(`[${this.username}] Ошибка еды: ${e.message}`)
      }
      try {
        if (sword) {
          const swordIdx = this.bot.inventory.slots.indexOf(sword)
          if (swordIdx >= 36 && swordIdx <= 44) {
            this.bot.setQuickBarSlot(swordIdx - 36)
          } else {
            await this.bot.equip(sword, 'hand')
          }
          console.log(`[${this.username}] Меч обратно`)
        }
      } catch (e) {}
      eating = false
    }

    const jumpAndAttack = (entity) => {
      if (eating || !canAttack || !this.bot || !this.behaviors.pvp) return
      canAttack = false

      this.bot.setControlState('jump', true)
      setTimeout(() => {
        if (!this.bot) { canAttack = true; return }
        this.bot.setControlState('jump', false)
        setTimeout(() => {
          if (!this.bot || !this.behaviors.pvp) { canAttack = true; return }
          this.bot.attack(entity)
          setTimeout(() => { canAttack = true }, 500)
        }, 200)
      }, 200)
    }

    const tick = () => {
      if (!this.behaviors.pvp || !this.bot || !this.alive) return
      if (eating) {
        stopAll()
        return
      }

      equipTotem()
      eatGoldenApple()
      if (eating) {
        stopAll()
        return
      }

      const nearest = getNearest()
      if (!nearest) { stopAll(); return }

      const dist = nearest.entity.position.distanceTo(this.bot.entity.position)
      const dir = nearest.entity.position.minus(this.bot.entity.position)
      this.bot.look(Math.atan2(-dir.x, -dir.z), 0)

      if (dist <= 4) {
        this.bot.setControlState('forward', true)
        this.bot.setControlState('sprint', dist > 2)
        jumpAndAttack(nearest.entity)
      } else if (dist <= 6) {
        this.bot.setControlState('forward', true)
        this.bot.setControlState('sprint', true)
      } else {
        this.bot.setControlState('forward', true)
        this.bot.setControlState('sprint', true)
      }
    }

    tick()
    const id = setInterval(tick, 200)
    this.intervals.push(id)
  }

  stopPvp() {
    this.behaviors.pvp = false
    if (this.bot) {
      this.bot.setControlState('forward', false)
      this.bot.setControlState('back', false)
      this.bot.setControlState('left', false)
      this.bot.setControlState('right', false)
      this.bot.setControlState('sprint', false)
      this.bot.setControlState('jump', false)
    }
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
