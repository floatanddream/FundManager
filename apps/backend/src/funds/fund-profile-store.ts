import type { DatabaseSync } from 'node:sqlite'

import type { FundProfileDetails as ProfileDetails, FundProfileStatus as ProfileStatus } from '@fundmanager/contracts'

export type { ProfileDetails, ProfileStatus }

export interface FundProfile {
    details: ProfileDetails | null    //基础档案(必填，可为空)

    status: ProfileStatus | null    //平台状态(必填，可为空)

    profileUpdatedAt: string | null    //档案采集时间(必填，可为空)

    statusUpdatedAt: string | null    //状态采集时间(必填，可为空)
}

/** 两个来源独立写入，保留缺失字段和较新报告期，名单按原顺序保存。 */
export function createProfileStore(database: DatabaseSync) {
    const read = database.prepare(`
        SELECT full_name AS fullName, company, managers, established_on AS establishedOn,
            net_assets_yi AS netAssetsYi, report_date AS reportDate, benchmark,
            risk_label AS riskLabel, trading_status AS tradingStatus,
            profile_updated_at AS profileUpdatedAt, status_updated_at AS statusUpdatedAt
        FROM fund_profiles WHERE fund_code = ?
    `)
    const saveDetails = database.prepare(`
        INSERT INTO fund_profiles (
            fund_code, full_name, company, managers, established_on, net_assets_yi, report_date, benchmark, profile_updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(fund_code) DO UPDATE SET
            full_name = excluded.full_name,
            company = coalesce(excluded.company, company),
            managers = coalesce(excluded.managers, managers),
            established_on = coalesce(excluded.established_on, established_on),
            net_assets_yi = CASE WHEN excluded.report_date >= coalesce(report_date, '') THEN excluded.net_assets_yi ELSE net_assets_yi END,
            report_date = CASE WHEN excluded.report_date >= coalesce(report_date, '') THEN excluded.report_date ELSE report_date END,
            benchmark = coalesce(excluded.benchmark, benchmark),
            profile_updated_at = excluded.profile_updated_at
    `)
    const saveStatus = database.prepare(`
        INSERT INTO fund_profiles (fund_code, risk_label, trading_status, status_updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(fund_code) DO UPDATE SET
            risk_label = coalesce(excluded.risk_label, risk_label),
            trading_status = coalesce(excluded.trading_status, trading_status),
            status_updated_at = excluded.status_updated_at
    `)

    return {
        get(code: string): FundProfile {
            const row = read.get(code) as (Omit<ProfileDetails, 'managers'> & Pick<ProfileStatus, 'riskLabel'>
                & Pick<FundProfile, 'profileUpdatedAt' | 'statusUpdatedAt'> & {
                managers: string | null    //经理名单 JSON(必填，可为空)

                tradingStatus: string | null    //交易状态 JSON(必填，可为空)
            }) | undefined
            return {
                details: row?.profileUpdatedAt ? {
                    fullName: row.fullName,
                    company: row.company,
                    managers: row.managers ? JSON.parse(row.managers) : null,
                    establishedOn: row.establishedOn,
                    netAssetsYi: row.netAssetsYi,
                    reportDate: row.reportDate,
                    benchmark: row.benchmark,
                } : null,
                status: row?.statusUpdatedAt ? {
                    riskLabel: row.riskLabel,
                    tradingStatus: row.tradingStatus ? JSON.parse(row.tradingStatus) : null,
                } : null,
                profileUpdatedAt: row?.profileUpdatedAt ?? null,
                statusUpdatedAt: row?.statusUpdatedAt ?? null,
            }
        },

        save(code: string, data: ProfileDetails | ProfileStatus, time: string) {
            if ('fullName' in data) {
                saveDetails.run(code, data.fullName, data.company, data.managers && JSON.stringify(data.managers),
                    data.establishedOn, data.netAssetsYi, data.reportDate, data.benchmark, time)
            } else {
                saveStatus.run(code, data.riskLabel, data.tradingStatus && JSON.stringify(data.tradingStatus), time)
            }
        },
    }
}
