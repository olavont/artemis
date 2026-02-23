import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Auth from '@/pages/Auth';
import { BrowserRouter } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';

// -- Mocks --

// Mocking useToast
const mockToast = vi.fn();
vi.mock('@/components/ui/use-toast', () => ({
    useToast: () => ({
        toast: mockToast
    })
}));

// Mocking Supabase Client
vi.mock('@/integrations/supabase/client', () => ({
    supabase: {
        auth: {
            getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
            setSession: vi.fn().mockResolvedValue({ error: null })
        },
        functions: {
            invoke: vi.fn()
        }
    }
}));

// Mocking local data hooks
vi.mock('@/hooks/useProxyData', () => ({
    getKeycloakUserId: vi.fn().mockReturnValue(null)
}));

// Mocking Capacitor
vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: vi.fn().mockReturnValue(false)
    },
    CapacitorHttp: {
        post: vi.fn(),
        get: vi.fn()
    }
}));

const renderWithRouter = (ui: React.ReactElement) => {
    return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('Auth Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
    });

    it('renders login form correctly', () => {
        renderWithRouter(<Auth />);
        expect(screen.getByLabelText(/Usuário/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Cliente/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Senha/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Entrar/i })).toBeInTheDocument();
    });

    it('triggers toast error when submitting empty fields', async () => {
        renderWithRouter(<Auth />);

        // Select and submit empty form
        const submitBtn = screen.getByRole('button', { name: /Entrar/i });
        fireEvent.submit(submitBtn.closest('form')!);

        // Assert that the toast was fired with error
        await waitFor(() => {
            expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({
                variant: "destructive",
                title: "Campos obrigatórios",
            }));
        });
    });

    it('calls edge functions when submitting valid credentials', async () => {
        // Setup successful mock responses for Edge Functions
        (supabase.functions.invoke as any).mockImplementation((funcName: string, options: any) => {
            if (funcName === 'get-client-config') {
                return Promise.resolve({ data: { VITE_KEYCLOAK_BASE_URL: 'mock_url' }, error: null });
            }
            if (funcName === 'uranus-login') {
                return Promise.resolve({ data: { token: 'mock-token', user: { id: 'user123', profile: 'agente' } }, error: null });
            }
            return Promise.resolve({ data: null, error: new Error('Unknown function') });
        });

        renderWithRouter(<Auth />);

        fireEvent.change(screen.getByLabelText(/Usuário/i), { target: { value: 'testuser' } });
        fireEvent.change(screen.getByLabelText(/Cliente/i), { target: { value: 'testclient' } });
        fireEvent.change(screen.getByLabelText(/Senha/i), { target: { value: 'secret' } });

        fireEvent.click(screen.getByRole('button', { name: /Entrar/i }));

        // Verify it called get-client-config
        await waitFor(() => {
            expect(supabase.functions.invoke).toHaveBeenCalledWith('get-client-config', expect.objectContaining({
                body: { client: 'testclient' }
            }));
        });

        // Verify it called uranus-login
        await waitFor(() => {
            expect(supabase.functions.invoke).toHaveBeenCalledWith('uranus-login', expect.objectContaining({
                body: expect.objectContaining({
                    username: 'testuser',
                    password: 'secret'
                })
            }));
        });
    });
});
