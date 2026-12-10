const hookTrainsCatalog = async () => {
    const listEl = document.getElementById('trains-list');
    const templateEl = document.getElementById('train-card-template');
    const loadingEl = document.getElementById('trains-loading');
    const errorEl = document.getElementById('trains-error');

    if (!listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/trains');
        if (!response.ok) {
            throw new Error(`Failed to load trains (${response.status})`);
        }

        const payload = await response.json();
        const trains = payload.trains || [];
        const fragment = document.createDocumentFragment();

        trains.forEach((train) => {
            const card = templateEl.content.cloneNode(true);
            const imageEl = card.querySelector('[data-field="image"]');

            imageEl.src = train.imageUrl;
            imageEl.alt = train.imageAlt || `${train.name} train`;

            card.querySelector('[data-field="name"]').textContent = train.name;
            card.querySelector('[data-field="operator"]').textContent = train.operator;
            card.querySelector('[data-field="type"]').textContent = train.type;
            card.querySelector('[data-field="speed"]').textContent = `${train.maxSpeedKmh} km/h`;
            card.querySelector('[data-field="seats"]').textContent = `${train.capacity} seats`;
            card.querySelector('[data-field="power"]').textContent = train.powerSource;
            card.querySelector('[data-field="description"]').textContent = train.description;
            card.querySelector('[data-field="best-for"]').textContent = train.bestFor;

            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
        if (loadingEl) {
            loadingEl.hidden = true;
        }
    } catch (error) {
        if (loadingEl) {
            loadingEl.hidden = true;
        }
        if (errorEl) {
            errorEl.hidden = false;
            errorEl.textContent = 'Unable to load trains right now. Please try again in a moment.';
        }
    }
};

const hookTripsCatalog = () => {
    const listEl = document.getElementById('trips-list');
    const templateEl = document.getElementById('trip-card-template');
    const loadingEl = document.getElementById('trips-loading');
    const errorEl = document.getElementById('trips-error');
    const paginationEl = document.getElementById('trips-pagination');
    const prevEl = document.getElementById('trips-prev');
    const nextEl = document.getElementById('trips-next');
    const pageInfoEl = document.getElementById('trips-page-info');
    const emptyEl = document.getElementById('trips-empty');
    const filtersFormEl = document.getElementById('filters');
    const regionSelectEl = document.getElementById('region-filter');
    const seasonSelectEl = document.getElementById('season-filter');
    const keywordEl = document.getElementById('keyword-filter');
    const clearBtnEl = document.getElementById('filters-clear');

    if (!listEl || !templateEl) {
        return;
    }

    let currentPage = 1;

    // The URL is the single source of truth: the controls just mirror it.
    const syncControlsFromUrl = () => {
        const params = new URLSearchParams(window.location.search);

        regionSelectEl.value = params.get('region') || 'all';
        seasonSelectEl.value = params.get('season') || 'all';
        keywordEl.value = params.get('q') || '';
    };

    const loadTrips = async () => {
        syncControlsFromUrl();
        emptyEl.hidden = true;
        if (loadingEl) {
            loadingEl.hidden = false;
        }
        if (errorEl) {
            errorEl.hidden = true;
        }

        try {
            const params = new URLSearchParams(window.location.search);
            const apiParams = new URLSearchParams({ limit: '10' });

            ['page', 'region', 'season', 'q'].forEach((name) => {
                if (params.has(name)) {
                    apiParams.set(name, params.get(name));
                }
            });

            const response = await fetch(`/api/trips?${apiParams}`);
            if (!response.ok) {
                throw new Error(`Failed to load trips (${response.status})`);
            }

            const payload = await response.json();
            const trips = payload.trips || [];
            const fragment = document.createDocumentFragment();

            trips.forEach((trip) => {
                const card = templateEl.content.cloneNode(true);

                card.querySelector('[data-field="card"]').classList.add(trip.region);
                card.querySelector('[data-field="name"]').textContent = trip.name;
                card.querySelector('[data-field="region"]').textContent = trip.region;
                card.querySelector('[data-field="start"]').textContent = trip.startStation;
                card.querySelector('[data-field="end"]').textContent = trip.endStation;
                card.querySelector('[data-field="duration"]').textContent = trip.duration;
                card.querySelector('[data-field="distance"]').textContent = `${trip.distance}km`;
                card.querySelector('[data-field="description"]').textContent = trip.description;

                const seasonEl = card.querySelector('[data-field="season"]');
                seasonEl.classList.add(`season-${trip.bestSeason}`);
                seasonEl.textContent = `Best in ${trip.bestSeason}`;

                card.querySelector('[data-field="link"]').href = `/trips/${trip.id}`;

                const highlightsEl = card.querySelector('[data-field="highlights"]');
                trip.highlights.forEach((highlight) => {
                    const tagEl = document.createElement('span');
                    tagEl.className = 'highlight-tag';
                    tagEl.textContent = highlight;
                    highlightsEl.appendChild(tagEl);
                });

                fragment.appendChild(card);
            });

            listEl.replaceChildren(fragment);
            const { page, totalPages, hasNextPage, hasPreviousPage } = payload.pagination;
            currentPage = page;

            emptyEl.hidden = trips.length > 0;
            paginationEl.hidden = totalPages === 0;
            pageInfoEl.textContent = `Page ${page} of ${totalPages}`;
            prevEl.disabled = !hasPreviousPage;
            nextEl.disabled = !hasNextPage;
            if (loadingEl) {
                loadingEl.hidden = true;
            }
        } catch (error) {
            if (loadingEl) {
                loadingEl.hidden = true;
            }
            if (errorEl) {
                errorEl.hidden = false;
                errorEl.textContent = 'Unable to load trips right now. Please try again in a moment.';
            }
        }
    };

    const goToPage = (pageNumber) => {
        const url = new URL(window.location.href);
        url.searchParams.set('page', pageNumber);
        window.history.pushState({}, '', url);
        loadTrips();
    };

    const applyFilters = () => {
        const url = new URL(window.location.href);
        const keyword = keywordEl.value.trim();

        if (regionSelectEl.value === 'all') {
            url.searchParams.delete('region');
        } else {
            url.searchParams.set('region', regionSelectEl.value);
        }

        if (seasonSelectEl.value === 'all') {
            url.searchParams.delete('season');
        } else {
            url.searchParams.set('season', seasonSelectEl.value);
        }

        if (keyword === '') {
            url.searchParams.delete('q');
        } else {
            url.searchParams.set('q', keyword);
        }

        // A new filter can have fewer pages, so always go back to page 1.
        url.searchParams.delete('page');

        window.history.pushState({}, '', url);
        loadTrips();
    };

    filtersFormEl.addEventListener('submit', (event) => {
        event.preventDefault();
        applyFilters();
    });
    regionSelectEl.addEventListener('change', applyFilters);
    seasonSelectEl.addEventListener('change', applyFilters);
    clearBtnEl.addEventListener('click', () => {
        window.history.pushState({}, '', window.location.pathname);
        loadTrips();
    });
    prevEl.addEventListener('click', () => goToPage(currentPage - 1));
    nextEl.addEventListener('click', () => goToPage(currentPage + 1));
    window.addEventListener('popstate', loadTrips);
    loadTrips();
};

const hookTripSchedules = () => {
    const sectionEl = document.getElementById('trip-schedules');
    if (!sectionEl) {
        return;
    }

    const tripId = sectionEl.dataset.tripId;
    const monthSelectEl = document.getElementById('schedule-month');
    const listEl = document.getElementById('schedules-list');
    const templateEl = document.getElementById('schedule-card-template');
    const loadingEl = document.getElementById('schedules-loading');
    const emptyEl = document.getElementById('schedules-empty');
    const errorEl = document.getElementById('schedules-error');

    const loadSchedules = async () => {
        loadingEl.hidden = false;
        emptyEl.hidden = true;
        errorEl.hidden = true;

        const query = monthSelectEl.value ? `?month=${encodeURIComponent(monthSelectEl.value)}` : '';

        try {
            const response = await fetch(`/api/trips/${encodeURIComponent(tripId)}/schedules${query}`);
            if (!response.ok) {
                throw new Error(`Failed to load schedules (${response.status})`);
            }

            const payload = await response.json();
            const schedules = payload.schedules || [];
            const fragment = document.createDocumentFragment();

            schedules.forEach((schedule) => {
                const card = templateEl.content.cloneNode(true);

                card.querySelector('[data-field="departure"]').textContent = schedule.departureTime;
                card.querySelector('[data-field="arrival"]').textContent = schedule.arrivalTime;

                const daysEl = card.querySelector('[data-field="days"]');
                schedule.daysOfWeek.forEach((day) => {
                    const dayEl = document.createElement('span');
                    dayEl.className = 'day-badge';
                    dayEl.textContent = day.substring(0, 3);
                    daysEl.appendChild(dayEl);
                });

                const bookEl = card.querySelector('[data-field="book"]');
                const unavailableEl = card.querySelector('[data-field="unavailable"]');
                if (schedule.status) {
                    bookEl.href = `/trips/booking/${schedule.id}`;
                } else {
                    bookEl.hidden = true;
                    unavailableEl.hidden = false;
                }

                fragment.appendChild(card);
            });

            listEl.replaceChildren(fragment);
            emptyEl.hidden = schedules.length > 0;
        } catch {
            listEl.replaceChildren();
            errorEl.hidden = false;
            errorEl.textContent = 'Unable to load schedules right now. Please try again in a moment.';
        } finally {
            loadingEl.hidden = true;
        }
    };

    monthSelectEl.addEventListener('change', loadSchedules);
    loadSchedules();
};

document.addEventListener('DOMContentLoaded', () => {
    hookTrainsCatalog();
    hookTripsCatalog();
    hookTripSchedules();
    hookBookingsAdmin();
    hookUserDashboard();
    hookUsersAdmin();
});

const hookBookingsAdmin = async () => {
    const sectionEl = document.getElementById('bookings-admin');

    if (!sectionEl) {
        return;
    }

    const listEl = sectionEl.querySelector('#bookings-list');
    const templateEl = sectionEl.querySelector('#booking-template');
    const loadingEl = sectionEl.querySelector('#bookings-loading');
    const emptyEl = sectionEl.querySelector('#bookings-empty');
    const errorEl = sectionEl.querySelector('#bookings-error');

    try {
        const response = await fetch('/api/bookings');
        if (!response.ok) {
            throw new Error(`Failed to load bookings`);
        }

        const { bookings } = await response.json();

        if (bookings.length === 0) {
            emptyEl.hidden = false;
            return;
        }
        
        const fragment = document.createDocumentFragment();

        bookings.forEach((booking) => {
            const clone = templateEl.content.cloneNode(true);

            clone.querySelector('.booking-id').textContent = booking.id;
            clone.querySelector('.booking-trip').textContent = booking.tripId;
            clone.querySelector('.booking-schedule').textContent = booking.scheduleId;
            clone.querySelector('.booking-class').textContent = booking.ticketClass;
            clone.querySelector('.booking-day').textContent = booking.selectedDay;
            clone.querySelector('.booking-date').textContent = booking.createdAt;

            const passengersEl = clone.querySelector('.booking-passengers');
            booking.passengers.forEach((passenger) => {
                const li = document.createElement('li');
                li.textContent = `${passenger.firstName} ${passenger.lastName}`;
                passengersEl.appendChild(li);
            });

            fragment.appendChild(clone);
        });

        listEl.replaceChildren(fragment);
    } catch (error) {
        console.error('Error loading bookings', error);
        errorEl.hidden = false;
    } finally {
        loadingEl.hidden = true;
    }
};

async function hookUserDashboard() {
    const dashboard = document.querySelector('#user-dashboard');

    if (!dashboard) return;

    const list = dashboard.querySelector('#dashboard-bookings');
    const template = dashboard.querySelector('#dashboard-booking-template');
    const loading = dashboard.querySelector('#dashboard-loading');
    const empty = dashboard.querySelector('#dashboard-empty');
    const errorMessage = dashboard.querySelector('#dashboard-error');

    try {
        const response = await fetch('/api/bookings/me');

        if (!response.ok) {
            throw new Error('Failed to fetch bookings');
        }

        const { bookings } = await response.json();

        if (bookings.length === 0) {
            empty.hidden = false;
            return;
        }

        const fragment = document.createDocumentFragment();

        bookings.forEach((booking) => {
            const card = template.content.cloneNode(true);

            card.querySelector('.booking-id').textContent =
                booking.id;

            card.querySelector('.booking-trip').textContent =
                booking.tripId;

            card.querySelector('.booking-schedule').textContent =
                booking.scheduleId;

            card.querySelector('.booking-class').textContent =
                booking.ticketClass;

            card.querySelector('.booking-day').textContent =
                booking.selectedDay;

            fragment.appendChild(card);
        });

        list.replaceChildren(fragment);

    } catch (error) {
        console.error(error);
        errorMessage.hidden = false;

    } finally {
        loading.hidden = true;
    }
}

const hookUsersAdmin = () => {
    const listEl = document.getElementById('users-list');
    const templateEl = document.getElementById('user-card-template');
    const loadingEl = document.getElementById('users-loading');
    const errorEl = document.getElementById('users-error');
    const emptyEl = document.getElementById('users-empty');
    const paginationEl = document.getElementById('users-pagination');
    const prevEl = document.getElementById('users-prev');
    const nextEl = document.getElementById('users-next');
    const pageInfoEl = document.getElementById('users-page-info');

    const formEl = document.getElementById('users-filter-form');
    const searchEl = document.getElementById('users-search');
    const roleEl = document.getElementById('users-role');
    const clearEl = document.getElementById('users-clear');

    if (!listEl || !templateEl || !formEl) return;

    let currentPage = 1;
    let requestId = 0;

    const loadUsers = async () => {
        const activeRequest = ++requestId;

        loadingEl.hidden = false;
        errorEl.hidden = true;
        emptyEl.hidden = true;

        prevEl.disabled = true;
        nextEl.disabled = true;

        try {
            const params = new URLSearchParams(
                window.location.search
            );

            searchEl.value = params.get('q') || '';
            roleEl.value = params.get('role') || '';

            const apiParams = new URLSearchParams({
                limit: '10'
            });

            ['page', 'role', 'q'].forEach((key) => {
                params.getAll(key).forEach((value) => {
                    apiParams.append(key, value);
                });
            });

            const response = await fetch(
                `/api/users?${apiParams}`
            );

            if (!response.ok) {
                throw new Error(
                    `Failed to load users (${response.status})`
                );
            }

            const payload = await response.json();

            if (activeRequest !== requestId) return;

            const users = payload.users || [];

            const fragment = document.createDocumentFragment();

            users.forEach((user) => {
                const card = templateEl.content.cloneNode(true);

                card.querySelector(
                    '[data-field="username"]'
                ).textContent = user.username;

                card.querySelector(
                    '[data-field="displayName"]'
                ).textContent = user.displayName;

                card.querySelector(
                    '[data-field="email"]'
                ).textContent = user.email;

                card.querySelector(
                    '[data-field="role"]'
                ).textContent = user.role?.name || 'Unknown';

                fragment.appendChild(card);
            });

            listEl.replaceChildren(fragment);

            const {
                page,
                totalPages,
                hasNextPage,
                hasPreviousPage
            } = payload.pagination;

            currentPage = page;

            emptyEl.hidden = users.length > 0;
            paginationEl.hidden = totalPages === 0;

            pageInfoEl.textContent =
                `Page ${page} of ${totalPages}`;

            prevEl.disabled = !hasPreviousPage;
            nextEl.disabled = !hasNextPage;

        } catch (error) {
            if (activeRequest !== requestId) return;

            console.error('Error loading users:', error);

            listEl.replaceChildren();
            paginationEl.hidden = true;
            errorEl.hidden = false;

            errorEl.textContent =
                'Unable to load users. Please check your filters or try again.';

        } finally {
            if (activeRequest === requestId) {
                loadingEl.hidden = true;
            }
        }
    };

    const applyFilters = () => {
        const url = new URL(window.location.href);

        const searchText = searchEl.value.trim();
        const role = roleEl.value;

        if (searchText) {
            url.searchParams.set('q', searchText);
        } else {
            url.searchParams.delete('q');
        }

        if (role) {
            url.searchParams.set('role', role);
        } else {
            url.searchParams.delete('role');
        }

        url.searchParams.set('page', '1');

        window.history.pushState({}, '', url);

        loadUsers();
    };

    const clearFilters = () => {
        searchEl.value = '';
        roleEl.value = '';

        applyFilters();
    };

    const goToPage = (pageNumber) => {
        const url = new URL(window.location.href);

        url.searchParams.set('page', pageNumber);

        window.history.pushState({}, '', url);

        loadUsers();
    };

    formEl.addEventListener('submit', (event) => {
        event.preventDefault();

        applyFilters();
    });

    roleEl.addEventListener('change', applyFilters);

    clearEl.addEventListener('click', clearFilters);

    prevEl.addEventListener('click', () => {
        goToPage(currentPage - 1);
    });

    nextEl.addEventListener('click', () => {
        goToPage(currentPage + 1);
    });

    window.addEventListener('popstate', loadUsers);

    loadUsers();
};