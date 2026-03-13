import { useState, useEffect } from 'react'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend,
  ChartData,
  ChartOptions,
} from 'chart.js'
import { Bar, Line } from 'react-chartjs-2'

// Register ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend,
)

// =============================================================================
// API Response Types
// =============================================================================

interface ScoreDistribution {
  label: string
  count: number
}

interface ScoresResponse {
  distribution: ScoreDistribution[]
}

interface TimelinePoint {
  date: string
  count: number
}

interface TimelineResponse {
  points: TimelinePoint[]
}

interface PassRateItem {
  item_id: number
  item_title: string
  pass_rate: number
  total_submissions: number
}

interface PassRatesResponse {
  items: PassRateItem[]
}

// =============================================================================
// Component State Types
// =============================================================================

type FetchState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string }

// =============================================================================
// Dashboard Component
// =============================================================================

interface DashboardProps {
  availableLabs: string[]
}

export default function Dashboard({ availableLabs }: DashboardProps) {
  const [selectedLab, setSelectedLab] = useState<string>(availableLabs[0] ?? '')
  const [token] = useState<string>(() => localStorage.getItem('api_key') ?? '')

  const [scoresState, setScoresState] = useState<FetchState<ScoresResponse>>({
    status: 'idle',
  })
  const [timelineState, setTimelineState] = useState<FetchState<TimelineResponse>>({
    status: 'idle',
  })
  const [passRatesState, setPassRatesState] = useState<FetchState<PassRatesResponse>>({
    status: 'idle',
  })

  // Fetch data when lab selection changes
  useEffect(() => {
    if (!selectedLab || !token) return

    fetchScores(selectedLab, token)
    fetchTimeline(selectedLab, token)
    fetchPassRates(selectedLab, token)
  }, [selectedLab, token])

  async function fetchScores(lab: string, authToken: string) {
    setScoresState({ status: 'loading' })
    try {
      const res = await fetch(`/analytics/scores?lab=${encodeURIComponent(lab)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data: ScoresResponse = await res.json()
      setScoresState({ status: 'success', data })
    } catch (err: unknown) {
      setScoresState({ status: 'error', message: (err as Error).message })
    }
  }

  async function fetchTimeline(lab: string, authToken: string) {
    setTimelineState({ status: 'loading' })
    try {
      const res = await fetch(`/analytics/timeline?lab=${encodeURIComponent(lab)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data: TimelineResponse = await res.json()
      setTimelineState({ status: 'success', data })
    } catch (err: unknown) {
      setTimelineState({ status: 'error', message: (err as Error).message })
    }
  }

  async function fetchPassRates(lab: string, authToken: string) {
    setPassRatesState({ status: 'loading' })
    try {
      const res = await fetch(`/analytics/pass-rates?lab=${encodeURIComponent(lab)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data: PassRatesResponse = await res.json()
      setPassRatesState({ status: 'success', data })
    } catch (err: unknown) {
      setPassRatesState({ status: 'error', message: (err as Error).message })
    }
  }

  function handleLabChange(e: React.ChangeEvent<HTMLSelectElement>) {
    setSelectedLab(e.target.value)
  }

  // Build chart data for scores (Bar chart)
  function buildScoresChart(): ChartData<'bar'> {
    const emptyData: ChartData<'bar'> = {
      labels: [],
      datasets: [],
    }

    if (scoresState.status !== 'success') return emptyData

    const { distribution } = scoresState.data
    const labels = distribution.map((d) => d.label)
    const counts = distribution.map((d) => d.count)

    return {
      labels,
      datasets: [
        {
          label: 'Number of Submissions',
          data: counts,
          backgroundColor: 'rgba(54, 162, 235, 0.6)',
          borderColor: 'rgba(54, 162, 235, 1)',
          borderWidth: 1,
        },
      ],
    }
  }

  // Build chart data for timeline (Line chart)
  function buildTimelineChart(): ChartData<'line'> {
    const emptyData: ChartData<'line'> = {
      labels: [],
      datasets: [],
    }

    if (timelineState.status !== 'success') return emptyData

    const { points } = timelineState.data
    const labels = points.map((p) => p.date)
    const counts = points.map((p) => p.count)

    return {
      labels,
      datasets: [
        {
          label: 'Submissions per Day',
          data: counts,
          backgroundColor: 'rgba(75, 192, 192, 0.2)',
          borderColor: 'rgba(75, 192, 192, 1)',
          borderWidth: 2,
          tension: 0.3,
        },
      ],
    }
  }

  // Render pass rates table
  function renderPassRatesTable() {
    if (passRatesState.status !== 'success') return null

    const { items } = passRatesState.data
    if (items.length === 0) {
      return <p>No pass rate data available.</p>
    }

    return (
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Pass Rate</th>
            <th>Total Submissions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.item_id}>
              <td>{item.item_title}</td>
              <td>{(item.pass_rate * 100).toFixed(1)}%</td>
              <td>{item.total_submissions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )
  }

  const commonChartOptions = {
    responsive: true,
    maintainAspectRatio: true,
  } satisfies ChartOptions<'bar'> | ChartOptions<'line'>

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>Dashboard</h1>
        <div className="lab-selector">
          <label htmlFor="lab-select">Select Lab: </label>
          <select
            id="lab-select"
            value={selectedLab}
            onChange={handleLabChange}
          >
            {availableLabs.map((lab) => (
              <option key={lab} value={lab}>
                {lab}
              </option>
            ))}
          </select>
        </div>
      </header>

      <section className="chart-section">
        <h2>Score Distribution</h2>
        {scoresState.status === 'loading' && <p>Loading scores...</p>}
        {scoresState.status === 'error' && <p>Error: {scoresState.message}</p>}
        {scoresState.status === 'success' && (
          <div className="chart-container">
            <Bar data={buildScoresChart()} options={commonChartOptions} />
          </div>
        )}
      </section>

      <section className="chart-section">
        <h2>Submission Timeline</h2>
        {timelineState.status === 'loading' && <p>Loading timeline...</p>}
        {timelineState.status === 'error' && <p>Error: {timelineState.message}</p>}
        {timelineState.status === 'success' && (
          <div className="chart-container">
            <Line data={buildTimelineChart()} options={commonChartOptions} />
          </div>
        )}
      </section>

      <section className="chart-section">
        <h2>Pass Rates</h2>
        {passRatesState.status === 'loading' && <p>Loading pass rates...</p>}
        {passRatesState.status === 'error' && <p>Error: {passRatesState.message}</p>}
        {passRatesState.status === 'success' && renderPassRatesTable()}
      </section>
    </div>
  )
}
