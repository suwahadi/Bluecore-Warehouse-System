export const CAMERA_OFF = 'Nyalakan kamera dulu, lalu scan label lagi.'

export const openDevices = async (): Promise<{ stream: MediaStream; audio: boolean }> => {
  let video: MediaStream
  try {
    video = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } })
  } catch {
    throw new Error(CAMERA_OFF)
  }
  try {
    const sound = await navigator.mediaDevices.getUserMedia({ audio: true })
    return { stream: new MediaStream([...video.getVideoTracks(), ...sound.getAudioTracks()]), audio: true }
  } catch {
    return { stream: video, audio: false }
  }
}

export const closeDevices = (stream: MediaStream): void => stream.getTracks().forEach(track => track.stop())
