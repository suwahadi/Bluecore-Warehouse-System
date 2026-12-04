export type AddProducerForm = { name: string; code: string; manufacturerNo: string; labelName: string; note: string; password: string }

export const addProducerProblem = (form: AddProducerForm): string | null => (form.manufacturerNo.trim() === '' ? 'Isi Kode BN (M).' : null)

export const addProducerBody = (form: AddProducerForm): { code: string; name: string; manufacturerNo: number; labelName: string | null; note: string } => ({
  code: form.code,
  name: form.name,
  manufacturerNo: Number(form.manufacturerNo.trim()),
  labelName: form.labelName.trim() || null,
  note: form.note,
})
