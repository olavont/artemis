import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const { action, userId, params } = await req.json()

    if (!userId) {
      throw new Error('User ID is required')
    }

    console.log(`Proxy request: action=${action}, userId=${userId}`)

    // Special case: allow creating/updating the profile BEFORE enforcing "profile exists".
    // This is required for Keycloak users that don't have a Supabase JWT (RLS blocks direct upserts from the frontend).
    if (action === 'sync_profile') {
      const incoming = params?.profile
      if (!incoming?.id || incoming.id !== userId) {
        throw new Error('Invalid profile payload (missing id or id mismatch)')
      }

      const upsertPayload = {
        id: incoming.id,
        nome: incoming.nome,
        matricula: incoming.matricula ?? null,
        perfil: incoming.perfil ?? 'agente',
        ativo: incoming.ativo ?? true,
        tenant: incoming.tenant ?? null,
        updated_at: incoming.updated_at ?? new Date().toISOString(),
      }

      const { data: upserted, error: upsertError } = await supabase
        .from('profiles')
        .upsert(upsertPayload)
        .select('id, nome, perfil, ativo, tenant')
        .single()

      if (upsertError) {
        console.error('sync_profile upsert error:', upsertError)
        throw upsertError
      }

      return new Response(
        JSON.stringify({ success: true, data: upserted }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    // Special case: allow fetching Uranus user data BEFORE enforcing "profile exists".
    // Reason: web browsers can fail with CORS when calling Uranus directly.
    if (action === 'get_uranus_user') {
      const accessToken = params?.access_token
      const username = params?.username

      if (!accessToken || !username) {
        throw new Error('Missing params.access_token or params.username')
      }

      const uranusApiUrl = Deno.env.get('URANUS_API_URL')
      const masterTenant = params?.master_tenant || Deno.env.get('URANUS_TENANT')

      console.log(`[get_uranus_user] Using masterTenant: ${masterTenant} for user: ${username}`)

      if (!uranusApiUrl || !masterTenant) {
        throw new Error('Uranus configuration missing (URANUS_API_URL / URANUS_TENANT)')
      }

      const url = `${uranusApiUrl.replace(/\/$/, '')}/core/users/${encodeURIComponent(username)}`
      console.log(`[get_uranus_user] Fetching Uranus user: ${username}`)

      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Tenant': masterTenant,
          'Content-Type': 'application/json',
        },
      })

      const json = await resp.json().catch(() => ({}))

      if (!resp.ok) {
        console.error('[get_uranus_user] Uranus error:', resp.status, json)
        throw new Error(`Uranus request failed (${resp.status})`)
      }

      return new Response(
        JSON.stringify({ success: true, data: json }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    // Verify user exists and get their role AND tenant
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, nome, perfil, ativo, tenant')
      .eq('id', userId)
      .single()

    if (profileError || !profile) {
      console.error('Profile not found:', profileError)
      throw new Error('User not found or inactive')
    }

    if (!profile.ativo) {
      throw new Error('User is inactive')
    }

    const isGestorOrAdmin = profile.perfil === 'gestor' || profile.perfil === 'admin'
    const userTenant = profile.tenant
    console.log(`User role: ${profile.perfil}, isGestorOrAdmin: ${isGestorOrAdmin}, tenant: ${userTenant}`)

    let data: any = null
    let error: any = null

    // Helper to add tenant filter when needed
    const addTenantFilter = (query: any) => {
      if (userTenant) {
        return query.eq('tenant', userTenant)
      }
      return query
    }

    switch (action) {
      case 'get_my_profile':
        // Return the current user's profile
        data = {
          id: profile.id,
          nome: profile.nome,
          perfil: profile.perfil,
          ativo: profile.ativo,
          tenant: profile.tenant
        }
        break

      case 'get_viaturas': {
        let query = supabase
          .from('viaturas')
          .select('*')
          .order('prefixo', { ascending: true })

        query = addTenantFilter(query)

        if (!isGestorOrAdmin) {
          // For Agents, only return vehicles assigned to their teams
          let userEquipeQuery = supabase
            .from('equipe_membros')
            .select('equipe_id')
            .eq('user_id', userId)
          userEquipeQuery = addTenantFilter(userEquipeQuery)

          const userEquipeResult = await userEquipeQuery

          if (userEquipeResult.error) {
            throw userEquipeResult.error
          }

          const equipeIds = userEquipeResult.data?.map(e => e.equipe_id) || []

          if (equipeIds.length === 0) {
            // Agent has no teams, return empty list
            data = []
            error = null
            break
          }

          let equipeViaturasQuery = supabase
            .from('equipe_viaturas')
            .select('viatura_id')
            .in('equipe_id', equipeIds)
          equipeViaturasQuery = addTenantFilter(equipeViaturasQuery)

          const equipeViaturasResult = await equipeViaturasQuery

          if (equipeViaturasResult.error) {
            throw equipeViaturasResult.error
          }

          const allowedViaturaIds = equipeViaturasResult.data?.map(v => v.viatura_id) || []

          if (allowedViaturaIds.length === 0) {
            data = []
            error = null
            break
          }

          query = query.in('id', allowedViaturaIds)
        }

        const result = await query
        data = result.data
        error = result.error
        break
      }

      case 'get_viatura': {
        // All authenticated users can see vehicle details (filtered by tenant)
        let query = supabase
          .from('viaturas')
          .select('*')
          .eq('id', params.id)
        query = addTenantFilter(query)
        const result = await query.single()
        data = result.data
        error = result.error
        break
      }

      case 'get_itens': {
        // All authenticated users can see items (filtered by tenant)
        let query = supabase
          .from('itens_viatura')
          .select('*')
          .order('nome', { ascending: true })
        query = addTenantFilter(query)
        const itensResult = await query
        data = itensResult.data
        error = itensResult.error
        break
      }

      case 'get_protocolos':
        if (isGestorOrAdmin) {
          // Gestors/admins see all protocols of their tenant
          let query = supabase
            .from('protocolos_empenho')
            .select(`
              *,
              viatura:viaturas(prefixo, placa, modelo),
              agente:profiles!protocolos_empenho_agente_responsavel_id_fkey(nome)
            `)
            .order('created_at', { ascending: false })
          query = addTenantFilter(query)
          const protocolosResult = await query
          data = protocolosResult.data
          error = protocolosResult.error
        } else {
          // Agents see only their own protocols (filtered by tenant)
          let query = supabase
            .from('protocolos_empenho')
            .select(`
              *,
              viatura:viaturas(prefixo, placa, modelo),
              agente:profiles!protocolos_empenho_agente_responsavel_id_fkey(nome)
            `)
            .eq('agente_responsavel_id', userId)
            .order('created_at', { ascending: false })
          query = addTenantFilter(query)
          const protocolosResult = await query
          data = protocolosResult.data
          error = protocolosResult.error
        }
        break

      case 'get_protocolo': {
        if (!params?.id) {
          throw new Error('Missing params.id')
        }

        let query = supabase
          .from('protocolos_empenho')
          .select(`
            *,
            viaturas (id, prefixo, placa, marca, modelo, km_inicial, km_atual),
            profiles!protocolos_empenho_agente_responsavel_id_fkey (nome, matricula),
            checklists_veiculo (
              id,
              tipo_checklist,
              km_atual,
              nivel_combustivel,
              nivel_oleo,
              condicoes_mecanicas,
              estado_geral,
              observacoes,
              created_at,
              checklist_itens (
                id,
                item_viatura_id,
                situacao,
                observacoes,
                itens_viatura (id, nome, categoria, codigo_patrimonio)
              )
            ),
            protocolos_devolucao (
              id,
              nome_agente,
              data_hora_devolucao,
              local_devolucao,
              latitude_devolucao,
              longitude_devolucao,
              observacoes,
              agente_responsavel_id,
              profiles:agente_responsavel_id (nome, matricula),
              checklists_veiculo (
                id,
                tipo_checklist,
                km_atual,
                nivel_combustivel,
                nivel_oleo,
                condicoes_mecanicas,
                estado_geral,
                observacoes,
                created_at,
                checklist_itens (
                  id,
                  item_viatura_id,
                  situacao,
                  observacoes,
                  itens_viatura (id, nome, categoria, codigo_patrimonio)
                )
              )
            )
          `)
          .eq('id', params.id)
        query = addTenantFilter(query)
        const protocoloResult = await query.maybeSingle()

        if (protocoloResult.error) {
          throw protocoloResult.error
        }

        if (!protocoloResult.data) {
          throw new Error('Protocolo não encontrado')
        }

        // Check access
        if (!isGestorOrAdmin && protocoloResult.data.agente_responsavel_id !== userId) {
          throw new Error('Unauthorized')
        }

        data = protocoloResult.data
        error = null
        break
      }


      case 'get_viatura_itens_config': {
        let query = supabase
          .from('viatura_itens_config')
          .select(`
            *,
            itens_viatura (id, nome, categoria, tipo, codigo_patrimonio)
          `)
          .eq('viatura_id', params.viatura_id)
        query = addTenantFilter(query)
        const configResult = await query
        data = configResult.data
        error = configResult.error
        break
      }

      case 'get_fotos_protocolo': {
        if (!params?.protocolo_empenho_id) {
          throw new Error('Missing params.protocolo_empenho_id')
        }

        // Verify access to this protocol (with tenant filter)
        let checkQuery = supabase
          .from('protocolos_empenho')
          .select('id, agente_responsavel_id')
          .eq('id', params.protocolo_empenho_id)
        checkQuery = addTenantFilter(checkQuery)
        const protocoloCheck = await checkQuery.single()

        if (protocoloCheck.error || !protocoloCheck.data) {
          throw new Error('Protocolo não encontrado')
        }

        if (!isGestorOrAdmin && protocoloCheck.data.agente_responsavel_id !== userId) {
          throw new Error('Unauthorized')
        }

        // Get fotos from check-in (filtered by tenant)
        let fotosQuery = supabase
          .from('fotos_checklist')
          .select('*')
          .eq('protocolo_empenho_id', params.protocolo_empenho_id)
        fotosQuery = addTenantFilter(fotosQuery)
        const fotosEmpenhoResult = await fotosQuery

        // Check for return protocol
        let devolucaoQuery = supabase
          .from('protocolos_devolucao')
          .select('id')
          .eq('protocolo_empenho_id', params.protocolo_empenho_id)
        devolucaoQuery = addTenantFilter(devolucaoQuery)
        const devolucaoResult = await devolucaoQuery.maybeSingle()

        let fotosDevolucao: any[] = []
        if (devolucaoResult.data) {
          let fotosDevolucaoQuery = supabase
            .from('fotos_checklist')
            .select('*')
            .eq('protocolo_devolucao_id', devolucaoResult.data.id)
          fotosDevolucaoQuery = addTenantFilter(fotosDevolucaoQuery)
          const fotosDevolucaoResult = await fotosDevolucaoQuery
          fotosDevolucao = fotosDevolucaoResult.data || []
        }

        data = [...(fotosEmpenhoResult.data || []), ...fotosDevolucao]
        error = fotosEmpenhoResult.error
        break
      }

      case 'get_profiles':
        if (isGestorOrAdmin) {
          let query = supabase
            .from('profiles')
            .select('*')
            .order('nome', { ascending: true })
          query = addTenantFilter(query)
          const profilesResult = await query
          data = profilesResult.data
          error = profilesResult.error
        } else {
          throw new Error('Unauthorized')
        }
        break

      case 'get_viaturas_disponiveis': {
        let query = supabase
          .from('viaturas')
          .select('*')
          .eq('status_operacional', 'disponivel')
          .order('prefixo', { ascending: true })
        query = addTenantFilter(query)
        const disponiveisResult = await query
        data = disponiveisResult.data
        error = disponiveisResult.error
        break
      }

      case 'create_viatura':
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only gestors and admins can create vehicles')
        }
        // Set tenant on new vehicle
        const viaturaData = { ...params.viatura, tenant: userTenant }
        const createResult = await supabase
          .from('viaturas')
          .insert([viaturaData])
          .select()
          .single()
        data = createResult.data
        error = createResult.error
        break

      case 'update_viatura': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only gestors and admins can update vehicles')
        }
        let updateQuery = supabase
          .from('viaturas')
          .update(params.viatura)
          .eq('id', params.id)
        updateQuery = addTenantFilter(updateQuery)
        const updateResult = await updateQuery.select().single()
        data = updateResult.data
        error = updateResult.error
        break
      }

      case 'delete_viatura': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only admins and gestors can delete vehicles')
        }
        let deleteQuery = supabase
          .from('viaturas')
          .delete()
          .eq('id', params.id)
        deleteQuery = addTenantFilter(deleteQuery)
        const deleteResult = await deleteQuery
        if (deleteResult.error) {
          const errAny: any = deleteResult.error
          // FK constraint: vehicle referenced by protocols
          if (errAny?.code === '23503') {
            throw new Error('Não é possível excluir esta viatura porque existem protocolos vinculados a ela.')
          }
          throw new Error(errAny?.message || 'Erro ao excluir viatura')
        }

        data = { deleted: true }
        error = null
        break
      }

      case 'save_viatura_items': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only gestors and admins can manage vehicle items')
        }

        // 1. Delete existing items (filtered by tenant)
        let deleteItemsQuery = supabase
          .from('viatura_itens_config')
          .delete()
          .eq('viatura_id', params.viatura_id)
        deleteItemsQuery = addTenantFilter(deleteItemsQuery)
        const deleteItemsResult = await deleteItemsQuery

        if (deleteItemsResult.error) {
          error = deleteItemsResult.error
          break
        }

        // 2. Insert new items if provided (with tenant)
        if (params.items && params.items.length > 0) {
          const itemsWithTenant = params.items.map((item: any) => ({
            ...item,
            tenant: userTenant
          }))
          const insertItemsResult = await supabase
            .from('viatura_itens_config')
            .insert(itemsWithTenant)

          data = insertItemsResult.data
          error = insertItemsResult.error
        } else {
          data = { success: true }
        }
        break
      }

      case 'create_checkin': {
        // Generate protocol number
        const { data: numeroProtocolo, error: numeroError } = await supabase.rpc("gerar_numero_protocolo")
        if (numeroError) throw numeroError

        // Create protocol (with tenant)
        const { data: protocolo, error: protocoloError } = await supabase
          .from("protocolos_empenho")
          .insert({
            numero_protocolo: numeroProtocolo,
            viatura_id: params.viatura_id,
            agente_responsavel_id: userId,
            nome_agente: params.nome_agente,
            observacoes: params.observacoes,
            local_empenho: params.local_empenho,
            latitude_empenho: params.latitude_empenho,
            longitude_empenho: params.longitude_empenho,
            status: 'em_andamento',
            tenant: userTenant,
            agentes_acompanhantes: params.agentes_acompanhantes || [] // Add this
          })
          .select()
          .single()

        if (protocoloError) throw protocoloError

        // Create checklist (with tenant)
        const { data: checklist, error: checklistError } = await supabase
          .from("checklists_veiculo")
          .insert({
            protocolo_empenho_id: protocolo.id,
            tipo_checklist: "empenho",
            km_atual: params.km_atual,
            nivel_oleo: params.nivel_oleo,
            nivel_combustivel: params.nivel_combustivel,
            condicoes_mecanicas: params.condicoes_mecanicas,
            observacoes: params.checklist_observacoes,
            tenant: userTenant
          })
          .select()
          .single()

        if (checklistError) throw checklistError

        // Insert checklist items
        if (params.checklist_items && params.checklist_items.length > 0) {
          const itemsToInsert = params.checklist_items.map((item: any) => ({
            checklist_veiculo_id: checklist.id,
            item_viatura_id: item.item_viatura_id,
            situacao: item.situacao,
            observacoes: item.observacoes
          }))

          const { error: itemsError } = await supabase
            .from("checklist_itens")
            .insert(itemsToInsert)

          if (itemsError) throw itemsError
        }

        // Update vehicle status (filtered by tenant)
        let updateViaturaQuery = supabase
          .from("viaturas")
          .update({
            status_operacional: "empenhada",
            km_atual: params.km_atual
          })
          .eq("id", params.viatura_id)
        updateViaturaQuery = addTenantFilter(updateViaturaQuery)
        const { error: updateError } = await updateViaturaQuery

        if (updateError) throw updateError

        data = { protocolo, checklist }
        break
      }

      case 'save_checkin_photos': {
        if (!params.photos || !Array.isArray(params.photos)) {
          throw new Error("Photos array is required")
        }

        // Add tenant to photos
        const photosWithTenant = params.photos.map((photo: any) => ({
          ...photo,
          tenant: userTenant
        }))

        const { error: photosError } = await supabase
          .from("fotos_checklist")
          .insert(photosWithTenant)

        if (photosError) throw photosError

        data = { success: true }
        break
      }

      case 'get_dashboard_filters_context': {
        let equipesQuery = supabase.from('equipes').select('*').order('nome')
        equipesQuery = addTenantFilter(equipesQuery)
        const equipesResult = await equipesQuery

        let localidadesQuery = supabase.from('localidades').select('*').order('nome')
        localidadesQuery = addTenantFilter(localidadesQuery)
        const localidadesResult = await localidadesQuery

        let userEquipeId = null
        let userLocalidadeId = null

        let userEquipeQuery = supabase.from('equipe_membros').select('equipe_id').eq('user_id', userId).maybeSingle()
        userEquipeQuery = addTenantFilter(userEquipeQuery)
        const userEquipeResult = await userEquipeQuery

        if (userEquipeResult.data) {
          userEquipeId = userEquipeResult.data.equipe_id
          let localidadeEquipeQuery = supabase.from('localidade_equipes').select('localidade_id').eq('equipe_id', userEquipeId).maybeSingle()
          const localidadeEquipeResult = await localidadeEquipeQuery
          if (localidadeEquipeResult.data) {
            userLocalidadeId = localidadeEquipeResult.data.localidade_id
          }
        }

        data = {
          isGestorOrAdmin,
          userEquipeId,
          userLocalidadeId,
          equipes: equipesResult.data || [],
          localidades: localidadesResult.data || []
        }
        error = null
        break
      }

      case 'get_dashboard_stats': {
        const periodo = params?.periodo || 7
        const filterEquipeId = params?.equipe_id
        const filterLocalidadeId = params?.localidade_id

        const dataInicio = new Date()
        dataInicio.setDate(dataInicio.getDate() - periodo)
        dataInicio.setHours(0, 0, 0, 0)
        const dataInicioISO = dataInicio.toISOString()

        let userEquipeId = null
        if (!isGestorOrAdmin) {
          let userEquipeQuery = supabase.from('equipe_membros').select('equipe_id').eq('user_id', userId).maybeSingle()
          userEquipeQuery = addTenantFilter(userEquipeQuery)
          const userEquipeResult = await userEquipeQuery
          if (userEquipeResult.data) {
            userEquipeId = userEquipeResult.data.equipe_id
          }
        }

        const effectiveEquipeId = (!isGestorOrAdmin) ? userEquipeId : (filterEquipeId === 'all' ? null : filterEquipeId)
        const effectiveLocalidadeId = (filterLocalidadeId === 'all' ? null : filterLocalidadeId)

        let allowedEquipeIds: string[] = []
        if (effectiveEquipeId) {
          allowedEquipeIds = [effectiveEquipeId]
        } else if (effectiveLocalidadeId) {
          let locEqQuery = supabase.from('localidade_equipes').select('equipe_id').eq('localidade_id', effectiveLocalidadeId)
          const locEqResult = await locEqQuery
          if (locEqResult.data) {
            allowedEquipeIds = locEqResult.data.map((le: any) => le.equipe_id)
          } else {
            allowedEquipeIds = ['00000000-0000-0000-0000-000000000000']
          }
        }

        let allowedViaturaIds: string[] | null = null
        let allowedAgentIds: string[] | null = null

        if (allowedEquipeIds.length > 0) {
          let eqViatQuery = supabase.from('equipe_viaturas').select('viatura_id').in('equipe_id', allowedEquipeIds)
          eqViatQuery = addTenantFilter(eqViatQuery)
          const eqViatResult = await eqViatQuery
          if (eqViatResult.data) {
            allowedViaturaIds = eqViatResult.data.map((ev: any) => ev.viatura_id)
          }

          let eqMemQuery = supabase.from('equipe_membros').select('user_id').in('equipe_id', allowedEquipeIds)
          eqMemQuery = addTenantFilter(eqMemQuery)
          const eqMemResult = await eqMemQuery
          if (eqMemResult.data) {
            allowedAgentIds = eqMemResult.data.map((em: any) => em.user_id)
          }
        }

        if (allowedEquipeIds.length > 0) {
          if (!allowedViaturaIds || allowedViaturaIds.length === 0) allowedViaturaIds = ['00000000-0000-0000-0000-000000000000']
          if (!allowedAgentIds || allowedAgentIds.length === 0) allowedAgentIds = ['00000000-0000-0000-0000-000000000000']
        }

        // Get vehicle counts by status (filtered by tenant)
        let viaturasQuery = supabase
          .from('viaturas')
          .select('status_operacional, km_atual, proxima_revisao')
        if (allowedViaturaIds) {
          viaturasQuery = viaturasQuery.in('id', allowedViaturaIds)
        }
        viaturasQuery = addTenantFilter(viaturasQuery)
        const viaturasResult = await viaturasQuery

        // Get protocols with completions for time average (filtered by tenant)
        let protocolosCompletosQuery = supabase
          .from('protocolos_empenho')
          .select(`
            id,
            agente_responsavel_id,
            data_hora_empenho,
            protocolos_devolucao(data_hora_devolucao)
          `)
          .gte('data_hora_empenho', dataInicioISO)

        if (!isGestorOrAdmin) {
          protocolosCompletosQuery = protocolosCompletosQuery.eq('agente_responsavel_id', userId)
        } else if (allowedAgentIds) {
          protocolosCompletosQuery = protocolosCompletosQuery.in('agente_responsavel_id', allowedAgentIds)
        }

        protocolosCompletosQuery = addTenantFilter(protocolosCompletosQuery)
        const protocolosCompletosResult = await protocolosCompletosQuery

        // Get checklists for km average (filtered by tenant)
        let checklistsEmpenhoQuery = supabase
          .from('checklists_veiculo')
          .select(`
            km_atual,
            protocolo_empenho_id,
            protocolos_empenho(agente_responsavel_id)
          `)
          .eq('tipo_checklist', 'empenho')
          .not('protocolo_empenho_id', 'is', null)
        checklistsEmpenhoQuery = addTenantFilter(checklistsEmpenhoQuery)
        const checklistsEmpenhoResult = await checklistsEmpenhoQuery

        let checklistsDevolucaoQuery = supabase
          .from('checklists_veiculo')
          .select(`
            km_atual,
            protocolo_devolucao_id,
            protocolos_devolucao(protocolo_empenho_id)
          `)
          .eq('tipo_checklist', 'devolucao')
          .not('protocolo_devolucao_id', 'is', null)
        checklistsDevolucaoQuery = addTenantFilter(checklistsDevolucaoQuery)
        const checklistsDevolucaoResult = await checklistsDevolucaoQuery

        // Get protocols by day for chart (filtered by tenant)
        let protocolosPorDiaQuery = supabase
          .from('protocolos_empenho')
          .select('data_hora_empenho, agente_responsavel_id')
          .gte('data_hora_empenho', dataInicioISO)

        if (allowedAgentIds) {
          protocolosPorDiaQuery = protocolosPorDiaQuery.in('agente_responsavel_id', allowedAgentIds)
        }
        protocolosPorDiaQuery = addTenantFilter(protocolosPorDiaQuery)
        const protocolosPorDiaResult = await protocolosPorDiaQuery

        // Get count of return checklists with divergent items (filtered by tenant)
        let divergenciasQuery = supabase
          .from('checklists_veiculo')
          .select('id, checklist_itens!inner(situacao), protocolos_devolucao!inner(agente_responsavel_id)')
          .eq('tipo_checklist', 'devolucao')
          .in('checklist_itens.situacao', ['ausente', 'incompleto'])

        if (!isGestorOrAdmin) {
          divergenciasQuery = divergenciasQuery.eq('protocolos_devolucao.agente_responsavel_id', userId)
        } else if (allowedAgentIds) {
          divergenciasQuery = divergenciasQuery.in('protocolos_devolucao.agente_responsavel_id', allowedAgentIds)
        }

        divergenciasQuery = addTenantFilter(divergenciasQuery)
        const divergenciasResult = await divergenciasQuery
        const divergenciasCount = divergenciasResult.data ? divergenciasResult.data.length : 0

        // Get list of recent divergent protocols (filtered by tenant)
        let divergenciasListQuery = supabase
          .from('checklists_veiculo')
          .select(`
            id,
            created_at,
            checklist_itens!inner(situacao),
            protocolos_devolucao!inner (
              id,
              data_hora_devolucao,
              nome_agente,
              agente_responsavel_id,
              protocolos_empenho!inner (
                id,
                numero_protocolo,
                viaturas (prefixo, placa)
              )
            )
          `)
          .eq('tipo_checklist', 'devolucao')
          .in('checklist_itens.situacao', ['ausente', 'incompleto'])
          .order('created_at', { ascending: false })
          .limit(20)

        if (!isGestorOrAdmin) {
          divergenciasListQuery = divergenciasListQuery.eq('protocolos_devolucao.agente_responsavel_id', userId)
        } else if (allowedAgentIds) {
          divergenciasListQuery = divergenciasListQuery.in('protocolos_devolucao.agente_responsavel_id', allowedAgentIds)
        }

        divergenciasListQuery = addTenantFilter(divergenciasListQuery)
        const divergenciasListResult = await divergenciasListQuery

        const divergenciasList = (divergenciasListResult.data || []).map((d: any) => ({
          numero_protocolo: d.protocolos_devolucao?.protocolos_empenho?.numero_protocolo,
          data_hora_devolucao: d.protocolos_devolucao?.data_hora_devolucao,
          nome_agente: d.protocolos_devolucao?.nome_agente,
          viatura: d.protocolos_devolucao?.protocolos_empenho?.viaturas ?
            `${d.protocolos_devolucao.protocolos_empenho.viaturas.prefixo} - ${d.protocolos_devolucao.protocolos_empenho.viaturas.placa}` : 'N/A',
          protocolo_empenho_id: d.protocolos_devolucao?.protocolos_empenho?.id
        }))

        // Get count of sinistros (filtered by tenant)
        let sinistrosQuery = supabase
          .from('sinistros')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', dataInicioISO)

        if (!isGestorOrAdmin) {
          sinistrosQuery = sinistrosQuery.eq('agente_id', userId)
        } else if (allowedAgentIds) {
          sinistrosQuery = sinistrosQuery.in('agente_id', allowedAgentIds)
        }

        sinistrosQuery = addTenantFilter(sinistrosQuery)
        const sinistrosResult = await sinistrosQuery
        const sinistrosCount = sinistrosResult.count || 0

        // Calculate time average
        let tempoMedioMinutos = 0
        if (protocolosCompletosResult.data) {
          let totalMinutos = 0
          let count = 0
          protocolosCompletosResult.data.forEach((p: any) => {
            if (p.protocolos_devolucao && p.protocolos_devolucao.length > 0) {
              const empenho = new Date(p.data_hora_empenho)
              const devolucao = new Date(p.protocolos_devolucao[0].data_hora_devolucao)
              const diffMinutos = Math.floor((devolucao.getTime() - empenho.getTime()) / (1000 * 60))
              if (diffMinutos > 0) {
                totalMinutos += diffMinutos
                count++
              }
            }
          })
          if (count > 0) {
            tempoMedioMinutos = Math.floor(totalMinutos / count)
          }
        }

        // Calculate km average
        let mediaKm = 0
        if (checklistsEmpenhoResult.data && checklistsDevolucaoResult.data) {
          let totalKm = 0
          let count = 0
          checklistsEmpenhoResult.data.forEach((empenho: any) => {
            // Further filter by Agent rules
            const protocoloAgenteId = empenho.protocolos_empenho?.agente_responsavel_id
            if (!isGestorOrAdmin) {
              if (protocoloAgenteId !== userId) return
            } else if (allowedAgentIds) {
              if (!allowedAgentIds.includes(protocoloAgenteId)) return
            }

            const devolucao = checklistsDevolucaoResult.data.find(
              (d: any) => d.protocolos_devolucao?.protocolo_empenho_id === empenho.protocolo_empenho_id
            )
            if (devolucao && devolucao.km_atual > empenho.km_atual) {
              totalKm += devolucao.km_atual - empenho.km_atual
              count++
            }
          })
          if (count > 0) {
            mediaKm = totalKm / count
          }
        }

        data = {
          viaturas: viaturasResult.data,
          protocolosPorDia: protocolosPorDiaResult.data || [],
          tempoMedioMinutos,
          mediaKm,
          divergenciasCount,
          divergenciasList,
          sinistrosCount
        }
        error = viaturasResult.error
        break
      }

      case 'create_checkout': {
        // Create return protocol (devolução) with tenant
        const { data: devolucao, error: devolucaoError } = await supabase
          .from("protocolos_devolucao")
          .insert({
            protocolo_empenho_id: params.protocolo_empenho_id,
            agente_responsavel_id: userId,
            nome_agente: params.nome_agente,
            observacoes: params.observacoes,
            local_devolucao: params.local_devolucao,
            latitude_devolucao: params.latitude_devolucao,
            longitude_devolucao: params.longitude_devolucao,
            tenant: userTenant,
            agentes_acompanhantes: params.agentes_acompanhantes || [] // Add this
          })
          .select()
          .single()

        if (devolucaoError) throw devolucaoError

        // Create checklist with tenant
        const { data: checklistDev, error: checklistDevError } = await supabase
          .from("checklists_veiculo")
          .insert({
            protocolo_devolucao_id: devolucao.id,
            tipo_checklist: "devolucao",
            km_atual: params.km_atual,
            nivel_oleo: params.nivel_oleo,
            nivel_combustivel: params.nivel_combustivel,
            condicoes_mecanicas: params.condicoes_mecanicas,
            observacoes: params.checklist_observacoes,
            tenant: userTenant
          })
          .select()
          .single()

        if (checklistDevError) throw checklistDevError

        // Insert checklist items
        if (params.checklist_items && params.checklist_items.length > 0) {
          const itemsToInsertDev = params.checklist_items.map((item: any) => ({
            checklist_veiculo_id: checklistDev.id,
            item_viatura_id: item.item_viatura_id,
            situacao: item.situacao,
            observacoes: item.observacoes
          }))

          const { error: itemsDevError } = await supabase
            .from("checklist_itens")
            .insert(itemsToInsertDev)

          if (itemsDevError) throw itemsDevError
        }

        // Update protocol status (filtered by tenant)
        let updateProtoQuery = supabase
          .from("protocolos_empenho")
          .update({ status: "concluido" })
          .eq("id", params.protocolo_empenho_id)
        updateProtoQuery = addTenantFilter(updateProtoQuery)
        const { error: updateProtoError } = await updateProtoQuery

        if (updateProtoError) throw updateProtoError

        // Update vehicle status and km_atual (filtered by tenant)
        let updateViaturaQuery = supabase
          .from("viaturas")
          .update({
            status_operacional: "disponivel",
            km_atual: params.km_atual
          })
          .eq("id", params.viatura_id)
        updateViaturaQuery = addTenantFilter(updateViaturaQuery)
        const { error: updateViaturaError } = await updateViaturaQuery

        if (updateViaturaError) throw updateViaturaError

        data = { devolucao, checklist: checklistDev }
        break
      }

      case 'save_checkout_photos': {
        if (!params.photos || !Array.isArray(params.photos)) {
          throw new Error("Photos array is required")
        }

        // Add tenant to photos
        const photosWithTenant = params.photos.map((photo: any) => ({
          ...photo,
          tenant: userTenant
        }))

        const { error: checkoutPhotosError } = await supabase
          .from("fotos_checklist")
          .insert(photosWithTenant)

        if (checkoutPhotosError) throw checkoutPhotosError

        data = { success: true }
        break
      }

      case 'create_item':
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only gestors and admins can create items')
        }
        const itemData = { ...params.item, tenant: userTenant }
        const createItemResult = await supabase
          .from('itens_viatura')
          .insert([itemData])
          .select()
          .single()
        data = createItemResult.data
        error = createItemResult.error
        break

      case 'update_item': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized: Only gestors and admins can update items')
        }
        let updateItemQuery = supabase
          .from('itens_viatura')
          .update(params.item)
          .eq('id', params.id)
        updateItemQuery = addTenantFilter(updateItemQuery)
        const updateItemResult = await updateItemQuery.select().single()
        data = updateItemResult.data
        error = updateItemResult.error
        break
      }


      case 'sync_uranus_users': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized')
        }

        const accessToken = params?.access_token || req.headers.get('Authorization')?.replace('Bearer ', '')
        // Use params.uranusApiUrl if provided (client-specific), else env var
        const uranusApiUrl = params?.uranusApiUrl || Deno.env.get('URANUS_API_URL')
        // Use params.master_tenant if provided, else env var
        const masterTenant = params?.master_tenant || Deno.env.get('URANUS_TENANT')

        if (!uranusApiUrl || !masterTenant || !accessToken) {
          throw new Error('Configuration or token missing')
        }

        console.log(`[sync_uranus_users] Starting sync for tenant ${masterTenant}...`)

        // Fetch all users recursively
        let allUsers: any[] = []
        let page = 0
        const limit = 50
        let hasMore = true

        while (hasMore) {
          const url = `${uranusApiUrl.replace(/\/$/, '')}/users?page=${page}&limit=${limit}`
          console.log(`[sync_uranus_users] Fetching URL: ${url}`)

          const resp = await fetch(url, {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'X-Tenant': masterTenant,
              'Content-Type': 'application/json',
            },
          })

          if (!resp.ok) {
            console.error(`[sync_uranus_users] Failed to fetch page ${page}: ${resp.status} ${resp.statusText}`)
            throw new Error(`Failed to fetch users from Uranus: ${resp.statusText}`)
          }

          const json = await resp.json()
          console.log(`[sync_uranus_users] Raw JSON response for page ${page}:`, JSON.stringify(json).substring(0, 500) + '...')

          const users = json.data || json.users || json.items || [] // Try multiple common shapes

          if (page === 0 && users.length === 0) {
            throw new Error(`DEBUG (Page 0 empty): URL: ${url} | Resp: ${JSON.stringify(json).substring(0, 300)}`);
          }

          console.log(`[sync_uranus_users] Extracted ${users.length} users from page ${page}`)

          if (users.length > 0) {
            allUsers = [...allUsers, ...users]
            page++
          } else {
            console.log(`[sync_uranus_users] No more users found on page ${page}. Ending loop.`)
            hasMore = false
          }
        }

        console.log(`[sync_uranus_users] Fetched ${allUsers.length} users. Upserting to tenant_users...`)

        if (allUsers.length > 0) {
          const upsertData = allUsers.map((u: any) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            login: u.login,
            active: u.active ?? true,
            tenant: userTenant, // Store in the current user's tenant context
            last_synced_at: new Date().toISOString()
          }))

          // Batch upsert (Supabase handles batch size, but for huge lists we might need chunking. 
          // Assuming < 1000 users for now, single batch is fine. If > 1000, consider chunking.)
          const { error: upsertError } = await supabase
            .from('tenant_users')
            .upsert(upsertData)

          if (upsertError) {
            console.error('[sync_uranus_users] Upsert error:', upsertError)
            throw upsertError
          }
        }

        data = { success: true, count: allUsers.length }
        error = null
        break
      }

      case 'get_uranus_users': {
        const page = params.page || 0
        const limit = params.limit || 30
        const search = params.search || ''

        console.log(`[get_uranus_users] Querying local tenant_users. Page: ${page}, Search: ${search}`)

        let query = supabase
          .from('tenant_users')
          .select('*', { count: 'exact' })
          .eq('active', true)
          .order('name', { ascending: true })
          .range(page * limit, (page + 1) * limit - 1)

        // Apply search if present
        if (search) {
          query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%,login.ilike.%${search}%`)
        }

        // Apply tenant filter
        query = addTenantFilter(query)

        const result = await query

        if (result.error) {
          console.error('[get_uranus_users] Error:', result.error)
          throw result.error
        }

        data = {
          users: result.data || [],
          total: result.count || 0
        }
        error = null
        break
      }

      case 'get_equipes': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized')
        }

        let query = supabase
          .from('equipes')
          .select(`
            *,
            equipe_membros (*),
            equipe_viaturas (*, viaturas (prefixo, placa, modelo))
          `)
          .order('nome')

        query = addTenantFilter(query)
        const result = await query
        data = result.data
        error = result.error
        break
      }

      case 'create_equipe': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized')
        }

        // 1. Create Equipe
        const equipeData = {
          nome: params.nome,
          tenant: userTenant
        }

        const { data: equipe, error: equipeError } = await supabase
          .from('equipes')
          .insert(equipeData)
          .select()
          .single()

        if (equipeError) throw equipeError

        // 2. Insert Members
        if (params.membros && params.membros.length > 0) {
          const membrosData = params.membros.map((m: any) => ({
            equipe_id: equipe.id,
            user_id: m.user_id,
            user_name: m.user_name,
            tenant: userTenant
          }))

          const { error: membrosError } = await supabase
            .from('equipe_membros')
            .insert(membrosData)

          if (membrosError) throw membrosError
        }

        // 3. Insert Viaturas
        if (params.viaturas && params.viaturas.length > 0) {
          const viaturasData = params.viaturas.map((vId: string) => ({
            equipe_id: equipe.id,
            viatura_id: vId,
            tenant: userTenant
          }))

          const { error: viaturasError } = await supabase
            .from('equipe_viaturas')
            .insert(viaturasData)

          if (viaturasError) throw viaturasError
        }

        data = equipe
        error = null
        break
      }

      case 'update_equipe': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized')
        }

        // 1. Update Equipe Name
        const { error: updateError } = await supabase
          .from('equipes')
          .update({ nome: params.nome })
          .eq('id', params.id)
          .eq('tenant', userTenant) // Security check

        if (updateError) throw updateError

        // 2. Sync Members (Delete all + Insert new)
        const { error: deleteMembrosError } = await supabase
          .from('equipe_membros')
          .delete()
          .eq('equipe_id', params.id)

        if (deleteMembrosError) throw deleteMembrosError

        if (params.membros && params.membros.length > 0) {
          const membrosData = params.membros.map((m: any) => ({
            equipe_id: params.id,
            user_id: m.user_id,
            user_name: m.user_name,
            tenant: userTenant
          }))

          const { error: membrosError } = await supabase
            .from('equipe_membros')
            .insert(membrosData)

          if (membrosError) throw membrosError
        }

        // 3. Sync Viaturas (Delete all + Insert new)
        const { error: deleteViaturasError } = await supabase
          .from('equipe_viaturas')
          .delete()
          .eq('equipe_id', params.id)

        if (deleteViaturasError) throw deleteViaturasError

        if (params.viaturas && params.viaturas.length > 0) {
          const viaturasData = params.viaturas.map((vId: string) => ({
            equipe_id: params.id,
            viatura_id: vId,
            tenant: userTenant
          }))

          const { error: viaturasError } = await supabase
            .from('equipe_viaturas')
            .insert(viaturasData)

          if (viaturasError) throw viaturasError
        }

        data = { success: true }
        error = null
        break
      }

      case 'create_signed_upload_url': {
        const bucket = params.bucket || 'fotos-checklist'
        const path = params.path

        if (!path) {
          throw new Error('Path is required')
        }

        const { data: signedData, error: signedError } = await supabase
          .storage
          .from(bucket)
          .createSignedUploadUrl(path)

        if (signedError) {
          throw signedError
        }

        data = signedData
        error = null
        break
      }

      case 'get_sinistros': {
        let query = supabase
          .from('sinistros')
          .select(`
            *,
            protocolos_empenho (numero_protocolo),
            fotos_sinistro (url_foto)
          `)
          .order('created_at', { ascending: false })

        // If not admin/gestor, only show own sinistros
        if (!isGestorOrAdmin) {
          query = query.eq('agente_id', userId)
        }

        query = addTenantFilter(query)
        const sinistrosResult = await query
        data = sinistrosResult.data
        error = sinistrosResult.error
        break
      }

      case 'create_sinistro': {
        // 1. Verify protocol exists
        const { data: protocolo, error: protocoloError } = await supabase
          .from('protocolos_empenho')
          .select('id')
          .eq('numero_protocolo', params.numero_protocolo)
          .single()

        if (protocoloError || !protocolo) {
          throw new Error('Protocolo não encontrado com este número.')
        }

        // 2. Create Sinistro
        const sinistroData = {
          protocolo_empenho_id: protocolo.id,
          descricao: params.descricao,
          agente_id: userId,
          tenant: userTenant
        }

        const { data: sinistro, error: sinistroError } = await supabase
          .from('sinistros')
          .insert(sinistroData)
          .select()
          .single()

        if (sinistroError) throw sinistroError

        // 3. Insert Photos
        if (params.photos && params.photos.length > 0) {
          const photosToInsert = params.photos.map((photo: any) => ({
            sinistro_id: sinistro.id,
            url_foto: photo.url_foto,
            tenant: userTenant
          }))

          const { error: photosError } = await supabase
            .from('fotos_sinistro')
            .insert(photosToInsert)

          if (photosError) throw photosError
        }

        data = sinistro
        error = null
        break
      }

      case 'get_localidades': {
        if (!isGestorOrAdmin) {
          throw new Error('Unauthorized')
        }
        let query = supabase
          .from('localidades')
          .select(`
            *,
            localidade_equipes (
              equipe_id,
              equipes (id, nome)
            )
          `)
          .order('nome')
        query = addTenantFilter(query)
        const result = await query
        data = result.data
        error = result.error
        break
      }

      case 'create_localidade': {
        if (!isGestorOrAdmin) throw new Error('Unauthorized')

        const localidadeData = {
          nome: params.nome,
          endereco: params.endereco,
          uf: params.uf,
          cidade: params.cidade,
          tenant: userTenant
        }

        const { data: localidade, error: createdError } = await supabase
          .from('localidades')
          .insert(localidadeData)
          .select()
          .single()

        if (createdError) throw createdError

        if (params.equipes && params.equipes.length > 0) {
          const equipesData = params.equipes.map((eId: string) => ({
            localidade_id: localidade.id,
            equipe_id: eId
          }))
          const { error: equipesError } = await supabase
            .from('localidade_equipes')
            .insert(equipesData)
          if (equipesError) throw equipesError
        }

        data = localidade
        error = null
        break
      }

      case 'update_localidade': {
        if (!isGestorOrAdmin) throw new Error('Unauthorized')

        const { error: updateError } = await supabase
          .from('localidades')
          .update({
            nome: params.nome,
            endereco: params.endereco,
            uf: params.uf,
            cidade: params.cidade
          })
          .eq('id', params.id)
          .eq('tenant', userTenant)

        if (updateError) throw updateError

        const { error: delError } = await supabase
          .from('localidade_equipes')
          .delete()
          .eq('localidade_id', params.id)

        if (delError) throw delError

        if (params.equipes && params.equipes.length > 0) {
          const equipesData = params.equipes.map((eId: string) => ({
            localidade_id: params.id,
            equipe_id: eId
          }))
          const { error: insError } = await supabase
            .from('localidade_equipes')
            .insert(equipesData)
          if (insError) throw insError
        }

        data = { success: true }
        error = null
        break
      }

      case 'delete_localidade': {
        if (!isGestorOrAdmin) throw new Error('Unauthorized')
        let deleteQuery = supabase
          .from('localidades')
          .delete()
          .eq('id', params.id)
        deleteQuery = addTenantFilter(deleteQuery)
        const deleteResult = await deleteQuery
        if (deleteResult.error) throw deleteResult.error
        data = { deleted: true }
        error = null
        break
      }

      default:
        throw new Error(`Unknown action: ${action}`)
    }

    if (error) {
      console.error('Query error:', error)
      throw error
    }

    return new Response(
      JSON.stringify({ data, success: true }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error) {
    console.error('Error in proxy-data:', error)

    const errAny: any = error
    const message =
      (errAny instanceof Error && errAny.message) ||
      errAny?.message ||
      errAny?.error_description ||
      (typeof errAny === 'string' ? errAny : null) ||
      'Unknown error'

    return new Response(
      JSON.stringify({
        error: message,
        success: false
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  }
})
