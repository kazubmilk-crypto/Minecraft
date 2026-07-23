const http = require('http')
const fs = require('fs')
const path = require('path')
const Bot = require('./bot.js')
const { generateUsername } = require('./usernames.js')

const PORT = process.env.PORT || 3000
const bots = {}

function addBot(username) {
  if (bots[username]) return false
  try {
    const bot = new Bot(username, {
    host: 'srv12.vrhosting.su',
    port: 25263,
    version: '1.16.5',
    password: 'zons123123',
    })
    bot.create()
    bots[username] = bot
    return true
  } catch(e) {
    console.error(`[${username}] Ошибка создания: ${e.message}`)
    return false
  }
}

function removeBot(username) {
  if (!bots[username]) return false
  bots[username].destroy()
  delete bots[username]
  return true
}

function startBot(username) {
  if (!bots[username]) return false
  if (bots[username].alive) return false
  try { bots[username].bot.quit() } catch(e) {}
  bots[username].bot = null
  bots[username].create()
  return true
}

function stopBot(username) {
  if (!bots[username]) return false
  if (!bots[username].alive) return false
  bots[username].stopBehavior()
  try { bots[username].bot.quit() } catch(e) {}
  bots[username].alive = false
  bots[username].registered = false
  bots[username].server = 'lobby'
  return true
}

function getAllStatus() {
  const result = {}
  for (const [name, bot] of Object.entries(bots)) {
    result[name] = bot.getStatus()
  }
  return result
}

const HTML = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8')

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url, `http://localhost:${PORT}`)

  if (url.pathname === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(HTML)
    return
  }

  if (url.pathname === '/api/bots' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(getAllStatus()))
    return
  }

  if (url.pathname === '/api/bot/add' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const ok = addBot(data.username)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok, username: data.username }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/remove' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const ok = removeBot(data.username)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok, username: data.username }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/start' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const ok = startBot(data.username)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok, username: data.username }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/stop' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const ok = stopBot(data.username)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok, username: data.username }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/command' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const bot = bots[data.username]
        if (!bot) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'Bot not found' }))
          return
        }
        if (data.command.startsWith('/')) {
          bot.command(data.command.substring(1))
        } else {
          bot.say(data.command)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/join' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const bot = bots[data.username]
        if (!bot) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'Bot not found' }))
          return
        }
        bot.command(`server ${data.server || 'grief-1'}`)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bots/create' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const count = Math.min(parseInt(data.count) || 1, 50)
        const created = []
        for (let i = 0; i < count; i++) {
          let username
          let attempts = 0
          do {
            username = generateUsername()
            attempts++
          } while (bots[username] && attempts < 100)
          if (!bots[username]) {
            addBot(username)
            created.push(username)
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, created }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname === '/api/bot/behavior' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const data = JSON.parse(body)
        const bot = bots[data.username]
        if (!bot) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'Bot not found' }))
          return
        }
        if (data.action === 'walk') {
          if (data.enable) bot.startRandomWalk()
          else bot.stopRandomWalk()
        } else if (data.action === 'chat') {
          if (data.enable) bot.startRandomChat()
          else bot.stopRandomChat()
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  res.writeHead(404)
  res.end('Not found')
})

server.listen(PORT, () => {
  console.log(`Панель управления ботами: http://localhost:${PORT}`)
})

process.on('SIGINT', () => {
  console.log('Остановка всех ботов...')
  for (const name of Object.keys(bots)) {
    removeBot(name)
  }
  process.exit(0)
})

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err.message)
})
