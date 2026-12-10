import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import 'react-toastify/dist/ReactToastify.css'
import { App } from '@/App'
import '@/resources/css/styles.scss'
import { applyUiPreferencesToDocument } from '@/store/slices/uiSlice'
import { store } from '@/store/store'

applyUiPreferencesToDocument(store.getState().ui)

const rootElement = document.getElementById('root')
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <Provider store={store}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Provider>
    </StrictMode>
  )
}
