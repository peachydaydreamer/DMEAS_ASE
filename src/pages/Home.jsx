export default function Home() {
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <h1 className="text-5xl font-bold text-red-500">
            DMEAS
        </h1>

        <h2 className="mt-4 text-2xl text-center font-semibold">
            Disaster Management and Emergency Alert System
        </h2>

        <p className="mt-4 text-slate-300 text-center max-w-xl">
            Report disasters, recieve emergency alerts, and stay informed during critical situations.
        </p>

        <button className="mt-8 bg-red-600 hover:bg-red-700 px-6 py-3 rounded-lg font-semibold">
            Get Started
        </button>
    </div>
  )
}
