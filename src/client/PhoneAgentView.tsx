/** Android Phone Agent session view. */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { PhoneDeviceId, PhoneDeviceInfo } from '../core/client.ts'
import type { PhoneRunView } from '../core/client.ts'
import type { PhoneScreenshotResponse } from '../remote/types.ts'
import type { PhoneViewActions } from './types.ts'
import { describePhoneAction, phoneActionOverlay, preferPhoneRunView } from './view-model.ts'
import css from './PhoneAgentView.module.css'

const SCREEN_REFRESH_MS = 1_200
const RUN_REFRESH_MS = 800

/** Full props of the Mobile conversation view. */
export type PhoneAgentPanelProps = InjectFace<PhoneViewActions> & PropsLocale<'phone-agent'>

/** Full props supplied by the registered Mobile conversation-view slot. */
export type PhoneAgentViewProps = ConvViewProps & PhoneAgentPanelProps

function deviceLabel(device: PhoneDeviceInfo): string {
  return device.model === undefined ? device.id : `${device.model} · ${device.id}`
}

function durationText(startedAt: number, completedAt = Date.now()): string {
  const duration = Math.max(0, completedAt - startedAt)
  return duration < 1_000 ? `${duration} ms` : `${(duration / 1_000).toFixed(1)} s`
}

/**
 * Render device selection, screenshot polling, lifecycle controls, and verified steps.
 * @param props - Session slot kit, bound Remote operations, and locale.
 * @returns Phone Agent tab content.
 */
export function PhoneAgentView({
  restoreState, persistState, getView, listDevices, connect, screenshot, start, pause, resume, stop, t,
}: PhoneAgentPanelProps) {
  const restored = useMemo(restoreState, [restoreState])
  const [run, setRun] = useState<PhoneRunView | undefined>(restored?.run)
  const [devices, setDevices] = useState<readonly PhoneDeviceInfo[]>([])
  const [selectedId, setSelectedId] = useState<PhoneDeviceId | undefined>(restored?.selectedId ?? restored?.run?.deviceId)
  const [address, setAddress] = useState('')
  const [task, setTask] = useState(restored?.task ?? restored?.run?.task ?? '')
  const [capture, setCapture] = useState<PhoneScreenshotResponse | undefined>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [pollError, setPollError] = useState<string | undefined>()

  const settle = useCallback(<T,>(result: Awaited<ReturnType<() => Promise<import('@deepseek-ai/dsh-typert-protocol').RemoteResult<T>>>>): T | undefined => {
    if (!result.ok) {
      setError(`${result.error.code}: ${result.error.message}`)
      return undefined
    }
    setError(undefined)
    return result.value
  }, [])

  const refreshDevices = useCallback(async (): Promise<void> => {
    const value = settle(await listDevices())
    if (value === undefined) return
    setDevices(value)
    setSelectedId((current) => {
      if (run?.deviceId !== undefined) return run.deviceId
      if (current !== undefined && value.some(device => device.id === current && device.status === 'device')) return current
      return value.find(device => device.status === 'device')?.id
    })
  }, [listDevices, run?.deviceId, settle])

  const refreshScreenshot = useCallback(async (): Promise<void> => {
    const deviceId = run?.deviceId ?? selectedId
    if (deviceId === undefined) return
    const value = settle(await screenshot(deviceId))
    if (value !== undefined) setCapture(value)
  }, [run?.deviceId, screenshot, selectedId, settle])

  useEffect(() => { void refreshDevices() }, [refreshDevices])
  useEffect(() => {
    persistState({
      ...(run === undefined ? {} : { run }),
      ...(selectedId === undefined ? {} : { selectedId }),
      task,
    })
  }, [persistState, run, selectedId, task])
  useEffect(() => {
    let active = true
    let timer: number | undefined
    const poll = async (): Promise<void> => {
      try {
        const result = await getView()
        if (!active) return
        if (result.ok) {
          if (result.value !== undefined) {
            const value = result.value
            setRun(current => preferPhoneRunView(current, value))
            setTask(current => current === '' ? value.task : current)
          }
          setPollError(undefined)
        } else {
          setPollError(`${result.error.code}: ${result.error.message}`)
        }
      } catch (reason: unknown) {
        if (active) setPollError(reason instanceof Error ? reason.message : String(reason))
      } finally {
        if (active) timer = window.setTimeout(() => { void poll() }, RUN_REFRESH_MS)
      }
    }
    void poll()
    return () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [getView])
  useEffect(() => {
    if (run?.deviceId !== undefined) setSelectedId(run.deviceId)
  }, [run?.deviceId])
  useEffect(() => {
    let active = true
    const poll = async (): Promise<void> => {
      const deviceId = run?.deviceId ?? selectedId
      if (deviceId === undefined) return
      const result = await screenshot(deviceId)
      if (!active) return
      if (result.ok) setCapture(result.value)
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, SCREEN_REFRESH_MS)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [run?.deviceId, screenshot, selectedId])

  const execute = async (operation: () => Promise<import('@deepseek-ai/dsh-typert-protocol').RemoteResult<PhoneRunView>>): Promise<void> => {
    setBusy(true)
    try {
      const value = settle(await operation())
      if (value !== undefined) setRun(current => preferPhoneRunView(current, value))
    } finally { setBusy(false) }
  }

  const begin = async (): Promise<void> => {
    if (selectedId === undefined) {
      setError(t('error.deviceRequired'))
      return
    }
    if (task.trim() === '') {
      setError(t('error.taskRequired'))
      return
    }
    await execute(() => start(selectedId, task.trim()))
  }

  const connectWireless = async (): Promise<void> => {
    if (address.trim() === '') return
    setBusy(true)
    try {
      const device = settle(await connect(address.trim()))
      if (device !== undefined) {
        setSelectedId(device.id)
        await refreshDevices()
      }
    } finally { setBusy(false) }
  }

  const selected = devices.find(device => device.id === selectedId)
  const running = run !== undefined && ['starting', 'running', 'pausing', 'stopping'].includes(run.status)
  const canStart = selected?.status === 'device' && !running && run?.status !== 'paused'
  const runActivity = run?.activity ?? (run?.status === 'starting'
    ? 'starting'
    : run?.status === 'paused'
      ? 'paused'
      : run?.status === 'stopping'
        ? 'stopping'
        : run !== undefined && ['completed', 'failed', 'stopped'].includes(run.status) ? 'finished' : 'thinking')
  const lastStep = run?.steps.at(-1)
  const overlay = useMemo(() => phoneActionOverlay(
    lastStep,
    run?.observation?.elements ?? [],
    capture?.width ?? run?.observation?.width ?? 0,
    capture?.height ?? run?.observation?.height ?? 0,
  ), [capture?.height, capture?.width, lastStep, run?.observation])

  const statusText = (status: PhoneDeviceInfo['status']): string => t(`status.${status}`)
  const screenContent = capture === undefined
    ? <div className={css.emptyScreen}>{t('screen.empty')}</div>
    : (
      <div className={css.screenCanvas}>
        <img className={css.screenImage} src={`data:image/png;base64,${capture.data}`} alt="Android screen" />
        {overlay !== undefined && <span className={css.actionOverlay} style={overlay} />}
        {lastStep !== undefined && <span className={css.actionBadge}>{describePhoneAction(lastStep.action)}</span>}
      </div>
    )
  const stepsContent = run === undefined || run.steps.length === 0
    ? run?.pendingStep === undefined
      ? <div className={css.emptySteps}>{t('steps.empty')}</div>
      : (
        <ol className={css.steps}>
          <li className={`${css.step} ${css.pendingStep}`}>
            <div className={css.stepTitle}>
              <strong>{run.pendingStep.step}.</strong> {describePhoneAction(run.pendingStep.action)}
            </div>
            <div className={css.pending}>{t(`activity.${run.pendingStep.phase}`)}</div>
          </li>
        </ol>
      )
    : (
      <ol className={css.steps}>
        {run.pendingStep !== undefined && (
          <li className={`${css.step} ${css.pendingStep}`}>
            <div className={css.stepTitle}>
              <strong>{run.pendingStep.step}.</strong> {describePhoneAction(run.pendingStep.action)}
            </div>
            <div className={css.pending}>{t(`activity.${run.pendingStep.phase}`)}</div>
          </li>
        )}
        {[...run.steps].reverse().map(step => (
          <li key={step.result.actionId} className={css.step}>
            <div className={css.stepTitle}>
              <strong>{step.step}.</strong> {describePhoneAction(step.action)}
            </div>
            <div className={step.result.verification.success ? css.success : css.failure}>
              {step.result.verification.success ? t('steps.success') : t('steps.failed')}
              {' · '}
              {step.result.verification.changed ? t('steps.changed') : t('steps.unchanged')}
            </div>
            {step.result.verification.evidence.length > 0
              && <div className={css.evidence}>{step.result.verification.evidence.join(' · ')}</div>}
            {step.result.error !== undefined
              && <div className={css.error}>{step.result.error.code}: {step.result.error.message}</div>}
            <details className={css.stepDetails}>
              <summary>{t('steps.details')}</summary>
              <dl className={css.detailGrid}>
                <dt>{t('steps.executed')}</dt>
                <dd>{step.result.executed === undefined
                  ? t('steps.unknown')
                  : step.result.executed ? t('common.yes') : t('common.no')}</dd>
                <dt>{t('steps.duration')}</dt>
                <dd>{durationText(step.startedAt ?? step.timestamp, step.completedAt ?? step.timestamp)}</dd>
                {step.result.stability !== undefined && <>
                  <dt>{t('steps.stability')}</dt>
                  <dd>
                    {step.result.stability.stable ? t('steps.stable') : t('steps.unstable')}
                    {' · '}{step.result.stability.samples} {t('steps.samples')}
                    {' · '}{step.result.stability.difference.toFixed(4)}
                  </dd>
                </>}
                <dt>{t('steps.stuck')}</dt>
                <dd>{step.result.stuck?.stuck === true
                  ? [step.result.stuck.reason, step.result.stuck.recovery].filter(Boolean).join(' · ')
                  : t('common.no')}</dd>
                {step.result.observation !== undefined && <>
                  <dt>{t('steps.foreground')}</dt>
                  <dd>{[step.result.observation.foregroundPackage, step.result.observation.activity]
                    .filter(Boolean).join(' · ') || t('steps.unknown')}</dd>
                  <dt>{t('steps.screen')}</dt>
                  <dd>{step.result.observation.width} × {step.result.observation.height}
                    {' · '}{step.result.observation.orientation}</dd>
                </>}
              </dl>
            </details>
          </li>
        ))}
      </ol>
    )

  return (
    <div className={css.root}>
      <section className={css.screenColumn}>
        <div className={css.deviceBar}>
          <label className={css.label} htmlFor="phone-device">{t('device.label')}</label>
          <select
            id="phone-device"
            className={css.select}
            value={selectedId ?? ''}
            disabled={running || busy}
            onChange={(event) => { setSelectedId(event.target.value as PhoneDeviceId); setCapture(undefined) }}
          >
            {devices.length === 0 && <option value="">{t('device.none')}</option>}
            {devices.map(device => <option key={device.id} value={device.id}>{deviceLabel(device)} · {statusText(device.status)}</option>)}
          </select>
          <Button size="sm" variant="toolbar" disabled={busy} onClick={() => { void refreshDevices() }}>{t('device.refresh')}</Button>
        </div>
        <div className={css.connectRow}>
          <input
            className={css.input}
            value={address}
            disabled={busy}
            placeholder={t('device.address')}
            onChange={(event) => { setAddress(event.target.value) }}
          />
          <Button size="sm" variant="outline" disabled={busy || address.trim() === ''} onClick={() => { void connectWireless() }}>{t('device.connect')}</Button>
        </div>
        <div className={css.screenFrame}>
          {screenContent}
        </div>
        <Button size="sm" variant="toolbar" disabled={selectedId === undefined || busy} onClick={() => { void refreshScreenshot() }}>{t('screen.refresh')}</Button>
      </section>

      <section className={css.controlColumn}>
        <div className={css.taskPanel}>
          <label className={css.label} htmlFor="phone-task">{t('task.label')}</label>
          <textarea
            id="phone-task"
            className={css.taskInput}
            value={task}
            disabled={running || busy}
            placeholder={t('task.placeholder')}
            onChange={(event) => { setTask(event.target.value) }}
          />
          <div className={css.actions}>
            <Button variant="primary" disabled={!canStart || busy} onClick={() => { void begin() }}>{t('action.start')}</Button>
            <Button variant="outline" disabled={!running || busy} onClick={() => { void execute(pause) }}>{t('action.pause')}</Button>
            <Button variant="outline" disabled={run?.status !== 'paused' || busy} onClick={() => { void execute(resume) }}>{t('action.resume')}</Button>
            <Button variant="ghost" disabled={run === undefined || ['completed', 'failed', 'stopped'].includes(run.status) || busy} onClick={() => { void execute(stop) }}>{t('action.stop')}</Button>
          </div>
          <p className={css.approval}>{t('approval.shared')}</p>
          {error !== undefined && <div role="alert" className={css.error}>{error}</div>}
          {pollError !== undefined && <div role="alert" className={css.error}>{pollError}</div>}
          {run?.message !== undefined && <div className={css.message}>{run.message}</div>}
        </div>

        <div className={css.stepsPanel}>
          <div className={css.stepsHeading}>
            <span>
              {t('steps.title')}
              {run?.traceTruncated === true
                && <small className={css.traceRange}> {t('steps.showing')} {run.traceStartStep ?? 1}-{run.stepCount}</small>}
            </span>
            {run !== undefined && <span className={css.runStatus}>{t(`activity.${runActivity}`)} · {run.stepCount}</span>}
          </div>
          {stepsContent}
        </div>
      </section>
    </div>
  )
}
