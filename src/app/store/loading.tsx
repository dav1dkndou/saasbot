import { Store } from 'lucide-react'

export default function Loading() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Navbar Placeholder */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-r from-slate-900/95 to-slate-800/95 backdrop-blur-sm border-b border-slate-700/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-slate-700 rounded animate-pulse"></div>
              <div className="w-32 h-6 bg-slate-700 rounded animate-pulse"></div>
            </div>
            <div className="hidden md:flex items-center space-x-6">
              <div className="w-16 h-4 bg-slate-700 rounded animate-pulse"></div>
              <div className="w-20 h-4 bg-slate-700 rounded animate-pulse"></div>
              <div className="w-12 h-4 bg-slate-700 rounded animate-pulse"></div>
              <div className="w-16 h-4 bg-slate-700 rounded animate-pulse"></div>
            </div>
          </div>
        </div>
      </div>
      
      {/* Hero Section */}
      <section className="pt-24 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-12">
            <div className="flex items-center justify-center gap-3 mb-6">
              <div className="bg-gradient-to-br from-blue-500 to-purple-600 w-16 h-16 rounded-2xl flex items-center justify-center">
                <Store className="w-8 h-8 text-white" />
              </div>
              <div className="w-64 h-12 bg-slate-700 rounded animate-pulse"></div>
            </div>
            <div className="w-96 h-6 bg-slate-700 rounded animate-pulse mx-auto mb-4"></div>
            <div className="w-80 h-6 bg-slate-700 rounded animate-pulse mx-auto mb-8"></div>
            
            {/* Search Bar Placeholder */}
            <div className="max-w-2xl mx-auto">
              <div className="w-full h-14 bg-slate-800/40 border border-slate-700/50 rounded-2xl animate-pulse"></div>
            </div>
          </div>
        </div>
      </section>

      {/* Stores Grid Placeholder */}
      <section className="pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6 animate-pulse">
                <div className="flex items-start gap-4 mb-4">
                  <div className="w-16 h-16 bg-slate-700 rounded-xl"></div>
                  <div className="flex-1">
                    <div className="w-24 h-5 bg-slate-700 rounded mb-2"></div>
                    <div className="w-20 h-4 bg-slate-700 rounded"></div>
                  </div>
                </div>
                <div className="w-full h-4 bg-slate-700 rounded mb-2"></div>
                <div className="w-3/4 h-4 bg-slate-700 rounded mb-4"></div>
                <div className="flex gap-2 mb-4">
                  <div className="w-16 h-6 bg-slate-700 rounded"></div>
                  <div className="w-20 h-6 bg-slate-700 rounded"></div>
                </div>
                <div className="flex justify-between mb-4">
                  <div className="w-20 h-4 bg-slate-700 rounded"></div>
                  <div className="w-16 h-4 bg-slate-700 rounded"></div>
                </div>
                <div className="w-full h-10 bg-slate-700 rounded"></div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
