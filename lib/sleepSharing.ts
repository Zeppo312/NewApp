import { supabase, getCachedUser } from "./supabase";
import type { SleepEntry, ConnectedUser } from "./sleepData";

// Interface für geteilte Einträge
export interface SleepEntryShare {
  id: string;
  entry_id: string;
  owner_id: string;
  shared_with_id: string;
  created_at: string;
}

export type LoadVisibleSleepOptions = {
  /**
   * Nur Einträge mit start_time >= sinceIso laden – plus alle offenen
   * (end_time IS NULL), damit ein laufender Schlaf nie herausfällt.
   */
  sinceIso?: string;
  /** Nur offene Einträge (end_time IS NULL) laden. Hat Vorrang vor sinceIso. */
  onlyActive?: boolean;
  /** Obergrenze der Zeilen (neueste zuerst). */
  limit?: number;
};

/**
 * Lädt alle sichtbaren Schlafeinträge (eigene und geteilte) in EINER Abfrage.
 *
 * Früher liefen nacheinander drei Abfragen über die gesamte Historie
 * (RPC get_all_visible_sleep_entries, Direktabfrage, Join über
 * sleep_entry_shares), die danach dedupliziert wurden. Die SELECT-Policies
 * auf sleep_entries decken inzwischen alle drei Wege ab (live geprüft
 * 09.12.2026): user_id / partner_id / shared_with_user_id = auth.uid(),
 * baby_id aus baby_members, id aus sleep_entry_shares und user_id aus
 * akzeptierten account_links. Eine RLS-geschützte Abfrage liefert also
 * dieselbe Menge – zusätzlich greifen dabei die Consent-Policies, die die
 * SECURITY-DEFINER-RPC umgangen hat.
 *
 * Ohne babyId wird bewusst NICHT mehr per or(user/partner/shared) eingeengt:
 * Diese Einschränkung galt nur für die alte Direktabfrage, die RPC lieferte
 * zusätzlich Baby-Mitgliedschaften und sleep_entry_shares. Mit der
 * Einschränkung würden z. B. neu verknüpfte Partnerkonten (partner_id zeigt
 * auf ein anderes Konto) laufende Einträge verlieren.
 */
export async function loadAllVisibleSleepEntries(
  babyId?: string,
  signal?: AbortSignal,
  options?: LoadVisibleSleepOptions,
): Promise<{
  success: boolean;
  entries?: SleepEntry[];
  error?: string;
}> {
  try {
    const { data: user } = await getCachedUser();
    if (!user || !user.user) {
      return { success: false, error: 'Nicht angemeldet' };
    }

    const sinceIso = !options?.onlyActive && options?.sinceIso ? new Date(options.sinceIso) : null;
    if (sinceIso && !Number.isFinite(sinceIso.getTime())) {
      return { success: false, error: 'Ungültiges sinceIso' };
    }

    let query = supabase.from('sleep_entries').select('*');

    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    if (options?.onlyActive) {
      query = query.is('end_time', null);
    } else if (sinceIso) {
      query = query.or(`end_time.is.null,start_time.gte.${sinceIso.toISOString()}`);
    }

    let ordered = query.order('start_time', { ascending: false });

    if (typeof options?.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0) {
      ordered = ordered.limit(Math.floor(options.limit));
    }

    const { data, error } = await (signal ? ordered.abortSignal(signal) : ordered);
    if (signal?.aborted) return { success: false, error: 'Read cancelled' };
    if (error) {
      console.error('loadAllVisibleSleepEntries: Fehler beim Laden:', error);
      return { success: false, error: error.message };
    }

    return { success: true, entries: (data ?? []) as SleepEntry[] };
  } catch (error) {
    console.error('loadAllVisibleSleepEntries: Unerwarteter Fehler:', error);
    return { success: false, error: String(error) };
  }
}

/**
 * Teilt einen Schlafeintrag mit einem Partner
 */
export async function shareEntryWithPartner(
  entryId: string,
  partnerId: string
): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const { data: user } = await getCachedUser();
    if (!user || !user.user) {
      console.log('shareEntryWithPartner: Kein Benutzer angemeldet');
      return { success: false, error: 'Nicht angemeldet' };
    }

    console.log(`shareEntryWithPartner: Teile Eintrag ${entryId} mit Partner ${partnerId}`);
    
    // Versuche zuerst die neue Funktion
    const { data, error } = await supabase.rpc('share_sleep_entry_v2', {
      p_entry_id: entryId,
      p_partner_id: partnerId
    });

    if (error) {
      console.error('shareEntryWithPartner: Fehler beim Teilen (neue Methode):', error);
      
      // Fallback: Direkte Freigabe über shared_with_user_id
      console.log('shareEntryWithPartner: Fallback - Direkte Spalte aktualisieren');
      
      const { error: updateError } = await supabase
        .from('sleep_entries')
        .update({ shared_with_user_id: partnerId })
        .eq('id', entryId)
        .eq('user_id', user.user.id);
        
      if (updateError) {
        console.error('shareEntryWithPartner: Fallback fehlgeschlagen:', updateError);
        return { success: false, error: updateError.message };
      }
      
      return { 
        success: true, 
        message: 'Eintrag erfolgreich geteilt (Fallback-Methode)'
      };
    }

    // Erfolg der RPC-Funktion überprüfen
    if (!data.success) {
      console.error('shareEntryWithPartner: RPC meldet Fehler:', data.error);
      return { success: false, error: data.error };
    }

    return { 
      success: true, 
      message: data.message || 'Eintrag erfolgreich geteilt'
    };
  } catch (error) {
    console.error('shareEntryWithPartner: Unerwarteter Fehler:', error);
    return { success: false, error: String(error) };
  }
}

/**
 * Hebt die Freigabe eines Schlafeintrags auf
 */
export async function unshareEntry(
  entryId: string,
  partnerId?: string
): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const { data: user } = await getCachedUser();
    if (!user || !user.user) {
      console.log('unshareEntry: Kein Benutzer angemeldet');
      return { success: false, error: 'Nicht angemeldet' };
    }

    console.log(`unshareEntry: Hebe Freigabe für Eintrag ${entryId} auf`);
    
    // Versuche zuerst die neue Funktion
    const { data, error } = await supabase.rpc('unshare_sleep_entry_v2', {
      p_entry_id: entryId,
      p_partner_id: partnerId || null
    });

    if (error) {
      console.error('unshareEntry: Fehler beim Aufheben der Freigabe (neue Methode):', error);
      
      // Fallback: Direkte Aktualisierung über shared_with_user_id
      console.log('unshareEntry: Fallback - Direkte Spalte aktualisieren');
      
      const { error: updateError } = await supabase
        .from('sleep_entries')
        .update({ shared_with_user_id: null })
        .eq('id', entryId)
        .eq('user_id', user.user.id);
        
      if (updateError) {
        console.error('unshareEntry: Fallback fehlgeschlagen:', updateError);
        return { success: false, error: updateError.message };
      }
      
      return { 
        success: true, 
        message: 'Freigabe erfolgreich aufgehoben (Fallback-Methode)'
      };
    }

    return { 
      success: true, 
      message: data.message || 'Freigabe erfolgreich aufgehoben'
    };
  } catch (error) {
    console.error('unshareEntry: Unerwarteter Fehler:', error);
    return { success: false, error: String(error) };
  }
}

/**
 * Migration von alten geteilten Einträgen zur neuen Tabelle
 * Nur für Administratoren
 */
export async function migrateSharedEntries(): Promise<{
  success: boolean;
  result?: any;
  error?: string;
}> {
  try {
    const { data: user } = await getCachedUser();
    if (!user || !user.user) {
      console.log('migrateSharedEntries: Kein Benutzer angemeldet');
      return { success: false, error: 'Nicht angemeldet' };
    }

    console.log('migrateSharedEntries: Starte Migration für Benutzer', user.user.id);
    
    // RPC-Funktion aufrufen
    const { data, error } = await supabase.rpc('migrate_existing_shared_entries');

    if (error) {
      console.error('migrateSharedEntries: Fehler bei der Migration:', error);
      return { success: false, error: error.message };
    }

    return { 
      success: true, 
      result: data
    };
  } catch (error) {
    console.error('migrateSharedEntries: Unerwarteter Fehler:', error);
    return { success: false, error: String(error) };
  }
} 
