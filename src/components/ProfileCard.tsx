import { useDemoCase } from '../hooks/useDemoCase'

export default function ProfileCard() {
  const { data } = useDemoCase()
  return <section className="profile"><strong>虚构档案</strong><h2>{data.profile.name}</h2><p>{data.profile.type}</p></section>
}
