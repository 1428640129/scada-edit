import type { Page, WebSocketRoute } from './fixtures'
function packet(header: number, body: Buffer) {
  const length: number[] = []
  let size = body.length
  do {
    let digit = size % 128
    size = Math.floor(size / 128)
    if (size) digit |= 128
    length.push(digit)
  } while (size)
  return Buffer.concat([Buffer.from([header, ...length]), body])
}
function mqttText(value: string) {
  const text = Buffer.from(value)
  return Buffer.concat([Buffer.from([text.length >> 8, text.length & 255]), text])
}
export async function broker(page: Page) {
  const sockets: WebSocketRoute[] = []
  const subscriptions: string[] = []
  const unsubscribed: string[] = []
  await page.routeWebSocket('ws://localhost:18884/mqtt', (socket) => {
    sockets.push(socket)
    let buffer = Buffer.alloc(0)
    socket.onMessage((message) => {
      buffer = Buffer.concat([buffer, Buffer.from(message)])
      while (buffer.length > 1) {
        let length = 0,
          multiplier = 1,
          index = 1
        let digit: number
        do {
          if (index >= buffer.length) return
          digit = buffer[index++]
          length += (digit & 127) * multiplier
          multiplier *= 128
        } while (digit & 128)
        if (buffer.length < index + length) return
        const type = buffer[0] >> 4,
          body = buffer.subarray(index, index + length)
        buffer = buffer.subarray(index + length)
        if (type === 1) socket.send(Buffer.from([0x20, 2, 0, 0]))
        if (type === 8 || type === 10) {
          let cursor = 2
          const grants: number[] = []
          while (cursor < body.length) {
            const size = body.readUInt16BE(cursor)
            cursor += 2
            const topic = body.subarray(cursor, cursor + size).toString()
            cursor += size
            if (type === 8) {
              subscriptions.push(topic)
              grants.push(0)
              cursor++
            } else unsubscribed.push(topic)
          }
          socket.send(
            type === 8
              ? packet(0x90, Buffer.from([body[0], body[1], ...grants]))
              : Buffer.from([0xb0, 2, body[0], body[1]]),
          )
        }
        if (type === 12) socket.send(Buffer.from([0xd0, 0]))
      }
    })
  })
  return {
    sockets,
    subscriptions,
    unsubscribed,
    publish(topic: string, value: unknown) {
      sockets
        .at(-1)!
        .send(
          packet(
            0x30,
            Buffer.concat([
              mqttText(topic),
              Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
            ]),
          ),
        )
    },
  }
}
