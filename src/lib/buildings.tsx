import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'

export interface Building { id: string; name: string; active: boolean }

export const ALL = 'all'
const KEY = 'maintplus-building'

interface State {
  buildings: Building[]
  selected: string
  select: (id: string) => void
}
const Context = createContext<State>({ buildings: [], selected: '', select: () => {} })

export function BuildingProvider({ children }: { children: ReactNode }) {
  const [buildings, setBuildings] = useState<Building[]>([])
  const [selected, setSelected] = useState(() => localStorage.getItem(KEY) ?? '')

  useEffect(
    () =>
      onSnapshot(collection(db, 'buildings'), (snap) =>
        setBuildings(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Building)
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      ),
    [],
  )

  const select = (id: string) => {
    localStorage.setItem(KEY, id)
    setSelected(id)
  }

  return <Context.Provider value={{ buildings, selected, select }}>{children}</Context.Provider>
}

export const useBuildings = () => useContext(Context)
