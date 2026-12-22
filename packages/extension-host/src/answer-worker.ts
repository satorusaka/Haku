// Reads one large answer in a thread of its own (HAK-559), started by answers.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { readAnswer } from './answers.ts'
import type { AnswerJob } from './answers.ts'

const { bytes, waiting } = workerData as AnswerJob
parentPort!.postMessage(readAnswer(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8'), waiting))
