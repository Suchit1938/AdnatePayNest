const dns = require('dns');
const mongoose = require('mongoose');

const getDnsLookupTimeoutMs = () =>
    Number(process.env.DNS_LOOKUP_TIMEOUT_MS || 8000);

const getMongoDnsServers = () =>
    String(process.env.MONGO_DNS_SERVERS || '')
        .split(',')
        .map((server) => server.trim())
        .filter(Boolean);

const getLocalMongoUri = () =>
    process.env.MONGO_LOCAL_URI || 'mongodb://127.0.0.1:27017/adnatepaynest';

const shouldUseLocalFallback = () =>
    process.env.MONGO_LOCAL_FALLBACK === 'true' ||
    (process.env.MONGO_LOCAL_FALLBACK !== 'false' && process.env.NODE_ENV !== 'production');

const withTimeout = (promise, ms, message) =>
    Promise.race([
        promise,
        new Promise((_, reject) => {
            setTimeout(() => reject(new Error(message)), ms);
        }),
    ]);

const verifySrvRecord = async (mongoUri) => {
    if (!mongoUri || !mongoUri.startsWith('mongodb+srv://')) {
        return;
    }

    const { hostname } = new URL(mongoUri);
    const dnsServers = getMongoDnsServers();

    if (dnsServers.length > 0) {
        dns.setServers(dnsServers);
    }

    const timeoutMs = getDnsLookupTimeoutMs();

    try {
        await withTimeout(
            dns.promises.resolveSrv(`_mongodb._tcp.${hostname}`),
            timeoutMs,
            `MongoDB Atlas DNS lookup timed out after ${timeoutMs / 1000}s`
        );
    } catch (error) {
        const isNotFound = error.code === 'ENOTFOUND' || /ENOTFOUND/i.test(error.message);
        const advice = isNotFound
            ? `The hostname "${hostname}" does not exist in DNS (NXDOMAIN). Check whether your MongoDB Atlas cluster was paused, deleted, or recreated with a new hostname.`
            : 'If this network blocks SRV DNS lookups, set MONGO_DNS_SERVERS=1.1.1.1,8.8.8.8 or use a standard mongodb:// connection string.';

        throw new Error(
            [
                `MongoDB Atlas DNS lookup failed for ${hostname}: ${error.message}.`,
                advice,
            ].join(' ')
        );
    }
};

const connectDB = async () => {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing from server/.env');
        }

        let mongoUri = process.env.MONGO_URI;
        const localFallbackAllowed = shouldUseLocalFallback();
        const localMongoUri = getLocalMongoUri();

        try {
            await verifySrvRecord(mongoUri);
        } catch (error) {
            if (!localFallbackAllowed || !mongoUri.startsWith('mongodb+srv://')) {
                throw error;
            }

            console.warn(error.message);
            console.warn(`Falling back to local MongoDB: ${localMongoUri}`);
            mongoUri = localMongoUri;
        }

        await mongoose.connect(mongoUri, {
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000,
        });

        console.log("MongoDB Connected");
    } catch (error) {
        throw error;
    }
};

module.exports = connectDB;
