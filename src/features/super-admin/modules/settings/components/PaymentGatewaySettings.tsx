'use client'

type SettingObject = { value?: unknown }

interface PaymentGatewaySettingsProps {
    settings: Record<string, unknown>
    onChange: (key: string, value: unknown) => void
    formData: Record<string, unknown>
}

export function PaymentGatewaySettings({ settings, onChange, formData }: PaymentGatewaySettingsProps) {
    const parseBoolean = (value: unknown, fallback: boolean): boolean => {
        if (typeof value === 'boolean') {
            return value
        }

        if (value === 'true') {
            return true
        }

        if (value === 'false') {
            return false
        }

        return fallback
    }

    const getValue = (key: string, defaultValue = false): boolean => {
        const formValue = formData[key]
        if (formValue !== undefined) {
            return parseBoolean(formValue, defaultValue)
        }

        const setting = settings[key]
        if (setting === undefined) {
            return defaultValue
        }

        if (typeof setting === 'object' && setting !== null && 'value' in setting) {
            return parseBoolean((setting as SettingObject).value, defaultValue)
        }

        return parseBoolean(setting, defaultValue)
    }

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-semibold text-white mb-2">Payment Gateway Configuration</h3>
                <p className="text-sm text-slate-400 mb-6">
                    Enable atau disable metode pembayaran QRIS.
                    <br />
                    <span className="text-xs text-slate-500">
                        Note: API credentials dikonfigurasi di .env.local
                    </span>
                </p>
            </div>

            <div className="bg-slate-800/30 rounded-xl p-6 border border-slate-700">
                <div className="mb-6">
                    <h4 className="text-md font-semibold text-white mb-2 flex items-center gap-2">
                        <span className="text-2xl"></span>
                        QRIS Payment Methods
                    </h4>
                    <p className="text-xs text-slate-400">
                        Pilih metode pembayaran QRIS yang aktif untuk customer
                    </p>
                </div>

                <div className="mb-6">
                    <div className="text-sm font-medium text-slate-300 mb-3 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-purple-500"></span>
                        Sakurupiah QRIS
                    </div>
                    <div className="space-y-2">
                        <label className="flex items-center justify-between p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors">
                            <div>
                                <div className="font-medium text-white">QRIS</div>
                                <div className="text-xs text-slate-400">Fee: 0.7% + Rp 350 | H+2 Settlement</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={getValue('payment_method_sakurupiah_qris', true)}
                                onChange={(e) => onChange('payment_method_sakurupiah_qris', e.target.checked)}
                                className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 focus:ring-offset-slate-800"
                            />
                        </label>

                        <label className="flex items-center justify-between p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors">
                            <div>
                                <div className="font-medium text-white">QRIS2</div>
                                <div className="text-xs text-slate-400">Fee: 0.9% + Rp 0 | H+2 Settlement</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={getValue('payment_method_sakurupiah_qris2', false)}
                                onChange={(e) => onChange('payment_method_sakurupiah_qris2', e.target.checked)}
                                className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 focus:ring-offset-slate-800"
                            />
                        </label>
                    </div>
                </div>

                <div>
                    <div className="text-sm font-medium text-slate-300 mb-3 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                        Sekalipay QRIS
                    </div>
                    <div className="space-y-2">
                        <label className="flex items-center justify-between p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors">
                            <div>
                                <div className="font-medium text-white">QRIS</div>
                                <div className="text-xs text-slate-400">Fee: Rp 200 + 0.7% | H+1 Settlement</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={getValue('payment_method_sekalipay_qris', true)}
                                onChange={(e) => onChange('payment_method_sekalipay_qris', e.target.checked)}
                                className="w-5 h-5 rounded border-slate-600 text-blue-600 focus:ring-blue-500 focus:ring-offset-slate-800"
                            />
                        </label>

                        <label className="flex items-center justify-between p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors">
                            <div>
                                <div className="font-medium text-white">QRIS Custom</div>
                                <div className="text-xs text-slate-400">Fee: Rp 350 + 0.7% | H+0 Settlement</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={getValue('payment_method_sekalipay_qris_custom', false)}
                                onChange={(e) => onChange('payment_method_sekalipay_qris_custom', e.target.checked)}
                                className="w-5 h-5 rounded border-slate-600 text-blue-600 focus:ring-blue-500 focus:ring-offset-slate-800"
                            />
                        </label>

                        <label className="flex items-center justify-between p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors">
                            <div>
                                <div className="font-medium text-white">QRIS Realtime</div>
                                <div className="text-xs text-slate-400">Fee: 1.8% | H+0 Settlement</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={getValue('payment_method_sekalipay_qrisrealtime', false)}
                                onChange={(e) => onChange('payment_method_sekalipay_qrisrealtime', e.target.checked)}
                                className="w-5 h-5 rounded border-slate-600 text-blue-600 focus:ring-blue-500 focus:ring-offset-slate-800"
                            />
                        </label>
                    </div>
                </div>
            </div>

            <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                <div className="flex gap-2">
                    <div className="text-blue-400 mt-0.5">(i)</div>
                    <div className="text-sm text-blue-300">
                        <p className="font-medium mb-1">Gateway Configuration</p>
                        <p className="text-xs text-blue-200/80">
                            API credentials untuk Sakurupiah dan Sekalipay dikonfigurasi di file <code className="bg-blue-900/30 px-1 rounded">.env.local</code>
                            <br />
                            Gateway akan otomatis dipilih berdasarkan metode pembayaran yang aktif.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    )
}
