import { useRouter } from 'next/navigation'

const LOGIN_PATH = '/auth/login'

export function UnauthorizedState() {
  const router = useRouter()

  const handleGoToLogin = () => {
    router.push(LOGIN_PATH)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 flex items-center justify-center">
      <div className="text-center">
        <div className="text-red-400 text-6xl mb-4"></div>
        <h1 className="text-white text-2xl font-bold mb-2">Access Denied</h1>
        <p className="text-slate-400 mb-4">You do not have permission to access this area</p>
        <button
          type="button"
          onClick={handleGoToLogin}
          className="px-6 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
        >
          Go to Login
        </button>
      </div>
    </div>
  )
}
