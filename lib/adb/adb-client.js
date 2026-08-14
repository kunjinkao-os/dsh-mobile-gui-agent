/** Managed direct-argv ADB process client. */
import { PhoneError } from "../core/index.js";
/** Direct ADB invocation wrapper over the Harness subprocess capability. */
export class AdbClient {
    subprocess;
    config;
    executable;
    /**
     * Create an ADB client.
     * @param subprocess - Execution-world subprocess provider.
     * @param config - Resolved ADB limits and timeouts.
     */
    constructor(subprocess, config) {
        this.subprocess = subprocess;
        this.config = config;
    }
    /**
     * Execute ADB and collect bounded UTF-8 streams.
     * @param argv - Arguments after the ADB executable.
     * @param stdoutMaxBytes - Maximum stdout bytes.
     * @param signal - Cooperative cancellation.
     * @returns Collected stdout and stderr.
     */
    async text(argv, stdoutMaxBytes, signal) {
        const executable = await this.resolve(signal);
        const operationSignal = combinedSignal(signal, this.config.commandTimeoutMs);
        const handle = this.subprocess.spawn({
            argv: [executable, ...argv],
            cwd: process.cwd(),
            stdio: {
                stdin: 'ignore',
                stdout: { maxBytes: stdoutMaxBytes },
                stderr: { maxBytes: this.config.diagnosticMaxBytes },
            },
            graceMs: this.config.processGraceMs,
            signal: operationSignal,
        });
        let outcome;
        try {
            outcome = await handle.done;
        }
        catch (error) {
            throw new PhoneError('PHONE_ADB_FAILED', `failed to start adb ${argv[0] ?? ''}`.trim(), error);
        }
        const stdoutRead = handle.collected.stdout?.readFrom(0);
        const stderrRead = handle.collected.stderr?.readFrom(0);
        if (stdoutRead === undefined || stderrRead === undefined) {
            throw new PhoneError('PHONE_ADB_FAILED', 'subprocess provider did not retain requested ADB streams');
        }
        if (operationSignal.aborted) {
            throw new PhoneError('PHONE_ACTION_TIMEOUT', `adb command timed out or was cancelled: ${argv.join(' ')}`, operationSignal.reason);
        }
        if (stdoutRead.lossy)
            throw new PhoneError('PHONE_ADB_FAILED', `adb stdout exceeded ${stdoutMaxBytes} bytes`);
        const stderr = stderrRead.text.trim();
        if (outcome.exitCode !== 0) {
            throw new PhoneError('PHONE_ADB_FAILED', stderr || `adb exited with code ${String(outcome.exitCode)}`);
        }
        return { stdout: stdoutRead.text, stderr: stderrRead.text };
    }
    /**
     * Execute ADB with raw bounded stdout for PNG or other binary data.
     * @param argv - Arguments after the ADB executable.
     * @param maxBytes - Maximum stdout bytes.
     * @param signal - Cooperative cancellation.
     * @returns Exact stdout bytes.
     */
    async binary(argv, maxBytes, signal) {
        const executable = await this.resolve(signal);
        const operationSignal = combinedSignal(signal, this.config.commandTimeoutMs);
        const handle = this.subprocess.spawn({
            argv: [executable, ...argv],
            cwd: process.cwd(),
            stdio: {
                stdin: 'ignore',
                stdout: 'pipe',
                stderr: { maxBytes: this.config.diagnosticMaxBytes },
            },
            graceMs: this.config.processGraceMs,
            signal: operationSignal,
        });
        const stdout = handle.stdout;
        if (stdout === undefined)
            throw new PhoneError('PHONE_ADB_FAILED', 'subprocess provider did not expose requested ADB stdout');
        const read = readBounded(stdout, maxBytes, () => { handle.terminate(); });
        let outcome;
        try {
            ;
            [outcome] = await Promise.all([handle.done, read.done]);
        }
        catch (error) {
            handle.terminate();
            await handle.waitForExit().catch(() => false);
            if (error instanceof PhoneError)
                throw error;
            throw new PhoneError('PHONE_ADB_FAILED', `failed to run adb ${argv[0] ?? ''}`.trim(), error);
        }
        const stderrRead = handle.collected.stderr?.readFrom(0);
        if (operationSignal.aborted) {
            throw new PhoneError('PHONE_ACTION_TIMEOUT', `adb command timed out or was cancelled: ${argv.join(' ')}`, operationSignal.reason);
        }
        if (outcome.exitCode !== 0) {
            throw new PhoneError('PHONE_ADB_FAILED', stderrRead?.text.trim() || `adb exited with code ${String(outcome.exitCode)}`);
        }
        return read.bytes();
    }
    resolve(signal) {
        this.executable ??= this.subprocess.resolveExecutable(this.config.adbPath, undefined, signal)
            .catch((error) => {
            this.executable = undefined;
            throw new PhoneError('PHONE_ADB_NOT_FOUND', `ADB executable ${JSON.stringify(this.config.adbPath)} is unavailable`, error);
        });
        return this.executable;
    }
}
/** Combine caller cancellation with one bounded command deadline. */
function combinedSignal(signal, timeoutMs) {
    const timeout = AbortSignal.timeout(timeoutMs);
    return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
}
/** Consume a raw stream without permitting unbounded buffering. */
function readBounded(stream, maxBytes, overflow) {
    const chunks = [];
    let size = 0;
    let settled = false;
    const done = new Promise((resolve, reject) => {
        stream.on('data', (chunk) => {
            if (settled)
                return;
            const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += bytes.byteLength;
            if (size > maxBytes) {
                settled = true;
                overflow();
                reject(new PhoneError('PHONE_ADB_FAILED', `ADB binary stdout exceeded ${maxBytes} bytes`));
                return;
            }
            chunks.push(bytes);
        });
        stream.once('error', (error) => {
            if (settled)
                return;
            settled = true;
            reject(error instanceof Error ? error : new Error(String(error)));
        });
        stream.once('end', () => {
            if (settled)
                return;
            settled = true;
            resolve();
        });
    });
    return { done, bytes: () => Buffer.concat(chunks, size) };
}
//# sourceMappingURL=adb-client.js.map