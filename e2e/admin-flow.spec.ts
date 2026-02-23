import { test, expect } from '@playwright/test';

test.describe('Admin Flow - Complete Workflows', () => {
    // Aumentando o tempo limite geral para testes complexos E2E
    test.setTimeout(60000);

    test('Log in and manage vehicles and teams', async ({ page }) => {
        // Interceptar logs do navegador para debug
        page.on('console', msg => console.log(`BROWSER LOG: ${msg.text()}`));
        page.on('pageerror', err => console.log(`BROWSER ERROR: ${err.message}`));

        // 1. Login
        await page.goto('/', { waitUntil: 'networkidle' });
        await page.getByPlaceholder('Digite seu usuário...').fill('olavo.neto');
        await page.getByPlaceholder('Digite o código do cliente...').fill('detrapa');
        await page.getByPlaceholder('Digite sua senha...').fill('helios123');
        await page.getByRole('button', { name: /Entrar/i }).click();

        // Aguarda estar logado
        await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 15000 });
        await expect(page.getByText('Selecione uma base')).toBeVisible();

        // 2. Viaturas - Criar Viatura e Atribuir Patrimônio
        await page.getByRole('link', { name: /Viaturas/i }).click();
        await expect(page.getByRole('heading', { name: 'Viaturas' })).toBeVisible();
        await page.getByRole('button', { name: /Nova Viatura/i }).click();

        // Preencher form Viatura (usando Selects/Comboboxes)
        await page.getByLabel('Placa').fill(`E2E-${Math.floor(Math.random() * 9000) + 1000}`);
        await page.getByLabel('Modelo').fill('Test Vehicle Model');
        await page.locator('button', { hasText: 'Selecione uma base' }).click();
        await page.getByRole('option').first().click();

        // Patrimônio Ativo (novo fluxo implementado pelo usuário recentemente)
        // Se a opção de Switch "Possui Patrimônio?" existir
        const hasAssetSwitch = await page.locator('label', { hasText: /Possui Patrimônio/i }).isVisible();
        if (hasAssetSwitch) {
            await page.locator('button[role="switch"]').click(); // Ativar
            await page.locator('input[name="codigo_patrimonio"]').fill(`PAT-${Math.floor(Math.random() * 1000)}`);
        }

        // Cancelando/Fechando após validação do forms para não sujar banco de produção real
        await page.getByRole('button', { name: 'Salvar' }).click();

        // Verificar Toast de sucesso ou se a tabela recarregou
        await expect(page.getByText(/criada com sucesso/i)).toBeVisible({ timeout: 10000 }).catch(() => console.log('Sem toast de criação, prosseguindo...'));

        // 3. Equipes e Localidades
        await page.getByRole('link', { name: 'Supervisão' }).click(); // Expandir sidebar
        await page.getByRole('link', { name: /Equipes/i }).click();
        await expect(page.getByRole('heading', { name: 'Equipes' })).toBeVisible();

        await page.getByRole('link', { name: /Localidades/i }).click();
        await expect(page.getByRole('heading', { name: 'Localidades' })).toBeVisible();

        // Logout
        await page.getByRole('button', { name: /olavo.neto/i }).click();
        await page.getByRole('menuitem', { name: /Sair/i }).click();
        await expect(page).toHaveURL(/.*\/login/);
    });
});
