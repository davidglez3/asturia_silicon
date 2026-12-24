import { describe, expect, it, vi } from 'vitest';
import { SimulatorClient, type WorkerLike } from '../../src/simulator/client';
import { PROTOCOL_VERSION, type Request, type Response } from '../../src/workers/protocol';

function setup() {
  const sent: Request[] = [];
  const worker: WorkerLike = {
    postMessage: (message) => void sent.push(message),
    terminate: vi.fn(),
    onmessage: null,
    onerror: null,
  };
  const crashed = vi.fn();
  const client = new SimulatorClient(worker, { state: vi.fn(), crashed });
  const receive = (data: Response) => worker.onmessage?.({ data } as MessageEvent<Response>);
  return { sent, worker, crashed, client, receive };
}

describe('SimulatorClient', () => {
  it('matches replies with their requests', async () => {
    const { client, sent, receive } = setup();
    const first = client.send({ type: 'run' });
    const second = client.send({ type: 'pause' });
    receive({ type: 'error', id: sent[1]!.id, message: 'no' });
    receive({ type: 'reply', id: sent[0]!.id, result: null });
    await expect(first).resolves.toBeNull();
    await expect(second).rejects.toThrow('no');
    expect(sent[0]!.version).toBe(PROTOCOL_VERSION);
  });

  it('rejects everything pending when the worker crashes', async () => {
    const { client, worker, crashed } = setup();
    const pending = client.send({ type: 'run' });
    worker.onerror?.({ message: 'unreachable' } as ErrorEvent);
    await expect(pending).rejects.toThrow('unreachable');
    await expect(client.send({ type: 'run' })).rejects.toThrow('unreachable');
    expect(crashed).toHaveBeenCalledExactlyOnceWith('unreachable');
    expect(worker.terminate).toHaveBeenCalled();
  });

  it('does not report a crash when disposed', async () => {
    const { client, crashed } = setup();
    const pending = client.send({ type: 'run' });
    client.dispose();
    await expect(pending).rejects.toThrow('cerrado');
    expect(crashed).not.toHaveBeenCalled();
  });
});
