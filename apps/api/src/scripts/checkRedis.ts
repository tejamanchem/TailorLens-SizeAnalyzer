import tls from 'node:tls';

function encodeResp(args: string[]): string {
  const parts = [`*${args.length}`];
  for (const arg of args) {
    const len = Buffer.byteLength(arg, 'utf8');
    parts.push(`$${len}`, arg);
  }
  return parts.join('\r\n') + '\r\n';
}

function sendCommands(urlStr: string, commands: string[][]): Promise<string[]> {
  const parsed = new URL(urlStr);
  const host = parsed.hostname;
  const port = Number(parsed.port || 6379);
  const username = decodeURIComponent(parsed.username || 'default');
  const password = decodeURIComponent(parsed.password || '');

  const allCmds = password ? [['AUTH', username, password], ...commands] : commands;

  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host }, () => {
      for (const cmd of allCmds) {
        socket.write(encodeResp(cmd));
      }
    });

    socket.setTimeout(10_000, () => {
      socket.destroy(new Error('Redis TLS connection timed out'));
    });

    let buffer = '';
    const lines: string[] = [];

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const parts = buffer.split('\r\n');
      buffer = parts.pop() ?? '';
      for (const line of parts) {
        if (line.length > 0) lines.push(line);
      }

      const completed = lines.filter(
        (l) => l.startsWith('+') || l.startsWith('-') || l.startsWith(':') || l === '$-1',
      );
      // Bulk string replies take two lines ($len + value), so wait until every command yields a terminal reply.
      const bulkValues = lines.reduce((count, line, idx) => {
        if (idx > 0 && lines[idx - 1]!.startsWith('$') && lines[idx - 1] !== '$-1') {
          return count + 1;
        }
        return count;
      }, 0);

      if (completed.length + bulkValues >= allCmds.length) {
        socket.end();
        resolve(lines);
      }
    });

    socket.on('error', reject);
  });
}

async function main() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.error('REDIS_URL is not set. Load ../../.env.local or export REDIS_URL.');
    process.exit(1);
  }

  const parsed = new URL(redisUrl);
  if (parsed.protocol !== 'rediss:') {
    console.warn(`Warning: expected rediss:// TLS URL, got ${parsed.protocol}`);
  }

  const key = 'tailorlens:healthcheck';
  const expectedVal = `ok-${Date.now()}`;
  const start = Date.now();

  const replies = await sendCommands(redisUrl, [
    ['PING'],
    ['SET', key, expectedVal, 'EX', '30'],
    ['GET', key],
    ['DEL', key],
  ]);

  const elapsedMs = Date.now() - start;
  const errReply = replies.find((r) => r.startsWith('-'));
  if (errReply) {
    console.error(`Redis error from ${parsed.host}: ${errReply}`);
    process.exit(1);
  }

  const pingOk = replies.includes('+PONG');
  const roundtripOk = replies.includes(expectedVal);

  console.log(`Redis TLS host: ${parsed.hostname}:${parsed.port || 6379}`);
  console.log(`AUTH + PING: ${pingOk ? 'PASS' : 'FAIL'}`);
  console.log(`SET/GET/DEL roundtrip: ${roundtripOk ? 'PASS' : 'FAIL'}`);
  console.log(`Elapsed: ${elapsedMs} ms`);

  if (!pingOk || !roundtripOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Redis check failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
