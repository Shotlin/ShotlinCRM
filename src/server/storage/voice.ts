import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Browsers record voice notes as WebM or MP4. WhatsApp only accepts Ogg/Opus for a voice message,
// so every recording is converted here before it is stored and sent.
export const convertToOggOpus = (input: Buffer) => convertAudio(input, 'ogg');
export const convertToMp3 = (input: Buffer) => convertAudio(input, 'mp3');

async function convertAudio(input: Buffer, format: 'ogg' | 'mp3'): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), 'voice-'));
  try {
    const source = path.join(dir, 'in');
    const target = path.join(dir, `out.${format}`);
    await writeFile(source, input);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        'ffmpeg',
        format === 'mp3'
          ? ['-nostdin', '-loglevel', 'error', '-y', '-i', source, '-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '96k', '-ar', '44100', '-ac', '1', '-f', 'mp3', target]
          : ['-nostdin', '-loglevel', 'error', '-y', '-i', source, '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', '-f', 'ogg', target],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let errors = '';
      child.stderr.on('data', (chunk) => (errors += String(chunk)));
      child.on('error', () => reject(new Error('Voice notes need ffmpeg on the server')));
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`The recording could not be converted: ${errors.slice(0, 200)}`))));
    });
    return await readFile(target);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
