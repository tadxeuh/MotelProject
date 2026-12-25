import { useQuery } from '@tanstack/react-query'
import { local } from './api'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Check } from 'lucide-react'
import { money, timeZone, dateLabel } from '../../lib/format'
import { schema, type Input, type Room } from './api'

const prices = {
  rent: 'Tiền thuê tháng đầu',
  deposit: 'Cọc nhận',
  electricPrice: 'Giá điện / kWh',
  waterPrice: 'Giá nước / m³',
  internetPrice: 'Internet / đường truyền',
  lines: 'Số đường truyền',
  fixed: 'Phí cố định',
}
const readings = { electricity: 'Điện (kWh)', water: 'Nước (m³)' }
const steps = ['Người ở', 'Ngày và chi phí', 'Bàn giao']
export default function MoveIn({
  room,
  save,
  locked,
}: {
  room: Room
  save: (data: Input) => Promise<void>
  locked: boolean
}) {
  const [step, setStep] = useState(0)
  const {
    register,
    watch,
    setValue,
    handleSubmit,
    trigger,
    formState: { errors },
  } = useForm<Input>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...room.defaults,
      rent: room.rent ?? undefined,
      others: '',
      method: 'cash',
      started: new Date()
        .toLocaleString('sv-SE', { timeZone })
        .slice(0, 16)
        .replace(' ', 'T'),
    },
  })
  const start = watch('started')
  const baseline = useQuery({
    queryKey: ['handover', room.id, start],
    enabled: step === 2 && !!start,
    queryFn: async ({ signal }) => {
      const { data, error } = await local!
        .rpc('get_handover_context', {
          rid: room.id,
          started: start + '+07:00',
        })
        .abortSignal(signal)
      if (error) throw error
      return data as Partial<
        Record<'electricity' | 'water', { value: number; at: string }>
      >
    },
    retry: false,
  })

  const [year, month, date] = start.slice(0, 10).split('-').map(Number)
  const first = new Date(Date.UTC(year, month, date))
  const rent = watch('rent'),
    deposit = watch('deposit')
  async function next() {
    const fields: (keyof Input)[] =
      step === 0
        ? ['primary', 'others']
        : ['started', ...(Object.keys(prices) as (keyof typeof prices)[])]
    if (await trigger(fields, { shouldFocus: true })) {
      setStep(step + 1)
      window.scrollTo(0, 0)
    }
  }
  return (
    <form
      noValidate
      onSubmit={
        step === 2
          ? handleSubmit(save)
          : (e) => {
              e.preventDefault()
              void next()
            }
      }
    >
      <p>
        Bước {step + 1}/3 · {steps[step]}
      </p>
      <fieldset disabled={locked}>
        {step === 0 && (
          <>
            <label>
              Người đại diện
              <input {...register('primary')} maxLength={120} />
            </label>
            <label>
              Người ở cùng (mỗi dòng một tên)
              <textarea {...register('others')} />
            </label>
          </>
        )}
        {step === 1 && (
          <label>
            Nhận phòng (giờ Việt Nam)
            <input type="datetime-local" {...register('started')} />
          </label>
        )}
        {step > 0 && (
          <div className="grid gap-x-3 sm:grid-cols-2">
            {Object.entries(step === 1 ? prices : readings).map(
              ([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    type="number"
                    min="0"
                    step={1}
                    inputMode="numeric"
                    {...register(name as keyof Input, { valueAsNumber: true })}
                  />
                </label>
              ),
            )}
          </div>
        )}
        {step === 2 &&
          (['electricity', 'water'] as const).map((kind) => {
            const last = baseline.data?.[kind]
            return (
              last && (
                <p key={kind}>
                  {readings[kind]} · Mốc gần nhất {last.value}{' '}
                  <button
                    className="link"
                    type="button"
                    onClick={() =>
                      setValue(kind, Math.trunc(last.value), {
                        shouldValidate: true,
                      })
                    }
                  >
                    Dùng phần nguyên
                  </button>
                </p>
              )
            )
          })}
        {step === 2 && baseline.isError && (
          <p role="alert">
            Không tải được mốc gần nhất. Đối chiếu đồng hồ trước khi nhập.
          </p>
        )}
        {step === 2 && (
          <>
            <div className="my-4 rounded-xl bg-green-50 p-4">
              <p>
                {watch('primary')} · {dateLabel(start.slice(0, 10))}{' '}
                {start.slice(11)}
              </p>
              <p>Cọc riêng · {money(deposit)}</p>
              <p>Tháng đầu · {money(rent)}</p>
              <b>Tổng nhận · {money(deposit + rent)}</b>
              <p className="mt-2">
                Kỳ đầu dự kiến {first.toLocaleDateString('vi-VN', { timeZone })}{' '}
                · Tiền phòng mặc định 0
              </p>
            </div>
            <label>
              Phương thức thu
              <select {...register('method')} className="block w-full">
                <option value="cash">Tiền mặt</option>
                <option value="bank">Chuyển khoản đã đối chiếu</option>
              </select>
            </label>
            <label>
              <input type="checkbox" {...register('confirmed')} /> Đã nhận đủ
            </label>
          </>
        )}
      </fieldset>
      {Object.keys(errors).length > 0 && (
        <p role="alert">
          Kiểm tra tên, ngày, số liệu và xác nhận đã nhận tiền.
        </p>
      )}
      <button className="cta" disabled={locked}>
        {step === 2 ? (
          <>
            Xác nhận nhận phòng <Check />
          </>
        ) : (
          <>
            Tiếp tục <ArrowRight />
          </>
        )}
      </button>
      {step > 0 && (
        <button
          disabled={locked}
          onClick={() => setStep(step - 1)}
          type="button"
        >
          Quay lại
        </button>
      )}
    </form>
  )
}
