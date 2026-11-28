import { useEffect, useState } from 'react'
import { readTrainingSessions } from '../services/storage/trainingStorage'

export function useTrainingRecords() {
  const [records, setRecords] = useState(readTrainingSessions)
  useEffect(() => {
    const refresh = () => setRecords(readTrainingSessions())
    window.addEventListener('storage', refresh)
    window.addEventListener('training-records-changed', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('training-records-changed', refresh)
    }
  }, [])
  return records
}
